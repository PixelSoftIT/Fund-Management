import { Router } from 'express';
import { exec, insert, query, queryOne, scalar, update, withTx } from '../db';
import { authorize } from '../auth';
import { stripeService } from '../services/stripe';
import { getOrgSettings } from './settings';
import { h, intParams, isBlank, money, parseDateOnly, toInt } from '../util';

// Sunday School / program terms, levels, sibling discounts and parent self-registration.
// Mounted at /api, so every path below starts with /program-terms or /program-registrations.
export const programsRouter = Router();
intParams(programsRouter, 'id');
const STAFF = ['Admin', 'ProgramCoordinator'];

// ---------- Levels ----------
programsRouter.get('/program-terms/levels', authorize(), h(async (_req, res) => {
  res.json(await query('SELECT id, name, sortOrder, isActive FROM program_levels WHERE isActive = 1 ORDER BY sortOrder, id'));
}));

programsRouter.post('/program-terms/levels', authorize(...STAFF), h(async (req, res) => {
  const b = req.body ?? {};
  const sortOrder = toInt(b.sortOrder) ?? 0;
  const id = await insert('program_levels', { name: b.name ?? '', sortOrder, isActive: true });
  res.json({ id, name: b.name ?? '', sortOrder, isActive: true });
}));

programsRouter.delete('/program-terms/levels/:id', authorize(...STAFF), h(async (req, res) => {
  if (!(await scalar('SELECT id FROM program_levels WHERE id = ?', [req.params.id]))) { res.status(404).end(); return; }
  await update('program_levels', req.params.id, { isActive: false }); // soft delete keeps history readable
  res.status(204).end();
}));

// ---------- Terms ----------
const TERM_SELECT = `SELECT t.id, t.name, t.startDate, t.endDate, t.feePerChild, t.isOpenForRegistration, t.isActive,
       (SELECT COUNT(*) FROM program_registration_children c WHERE c.programTermId = t.id) AS registeredChildCount
  FROM program_terms t`;

programsRouter.get('/program-terms', authorize(), h(async (_req, res) => {
  res.json(await query(`${TERM_SELECT} ORDER BY t.id`));
}));

programsRouter.post('/program-terms', authorize(...STAFF), h(async (req, res) => {
  const b = req.body ?? {};
  const start = parseDateOnly(b.startDate), end = parseDateOnly(b.endDate);
  if (!start || !end) { res.status(400).send('Start and end dates are required.'); return; }
  const id = await insert('program_terms', {
    name: b.name ?? '', startDate: start, endDate: end, feePerChild: Number(b.feePerChild) || 0,
    isOpenForRegistration: true, isActive: true, createdAtUtc: new Date(),
  });
  res.json(await queryOne(`${TERM_SELECT} WHERE t.id = ?`, [id]));
}));

programsRouter.post('/program-terms/:id/toggle-open', authorize(...STAFF), h(async (req, res) => {
  const t: any = await queryOne('SELECT * FROM program_terms WHERE id = ?', [req.params.id]);
  if (!t) { res.status(404).end(); return; }
  await update('program_terms', t.id, { isOpenForRegistration: !t.isOpenForRegistration });
  res.status(204).end();
}));

// ---------- Sibling discount tiers ----------
programsRouter.get('/program-terms/discount-tiers', authorize(...STAFF), h(async (_req, res) => {
  res.json(await query('SELECT id, childPosition, discountPercent FROM sibling_discount_tiers ORDER BY childPosition'));
}));

programsRouter.post('/program-terms/discount-tiers', authorize(...STAFF), h(async (req, res) => {
  const pos = toInt(req.body?.childPosition), pct = Number(req.body?.discountPercent);
  if (pos === null || pos < 1) { res.status(400).send('Child position must be 1 or greater.'); return; }
  if (!(pct >= 0 && pct <= 100)) { res.status(400).send('Discount percent must be between 0 and 100.'); return; }
  const existing: any = await queryOne('SELECT id FROM sibling_discount_tiers WHERE childPosition = ?', [pos]);
  if (existing) await update('sibling_discount_tiers', existing.id, { discountPercent: pct });
  else await insert('sibling_discount_tiers', { childPosition: pos, discountPercent: pct });
  res.status(204).end();
}));

programsRouter.delete('/program-terms/discount-tiers/:id', authorize(...STAFF), h(async (req, res) => {
  const n = await exec('DELETE FROM sibling_discount_tiers WHERE id = ?', [req.params.id]);
  if (!n) { res.status(404).end(); return; }
  res.status(204).end();
}));

// ---------- Quote + registration ----------
class QuoteError extends Error {}

interface QuoteLine { input: any; position: number; baseFee: number; discountPercent: number; feeCharged: number }

async function computeQuote(programTermId: number | null, children: any[]): Promise<QuoteLine[]> {
  const term: any = programTermId === null ? null : await queryOne('SELECT * FROM program_terms WHERE id = ?', [programTermId]);
  if (!term || !term.isOpenForRegistration) throw new QuoteError('This program term is not currently open for registration.');
  const tiers = await query<{ childPosition: number; discountPercent: number }>(
    'SELECT childPosition, discountPercent FROM sibling_discount_tiers ORDER BY childPosition');
  const discountFor = (position: number) => {
    if (!tiers.length) return 0;
    const exact = tiers.find(t => t.childPosition === position);
    if (exact) return exact.discountPercent;
    const highest = tiers[tiers.length - 1];
    return position > highest.childPosition ? highest.discountPercent : 0;
  };
  // Oldest child first = position 1.
  const ordered = [...children].sort((a, b) => String(a.dateOfBirth).localeCompare(String(b.dateOfBirth)));
  return ordered.map((input, i) => {
    const position = i + 1;
    const discountPercent = discountFor(position);
    const baseFee = term.feePerChild;
    return { input, position, baseFee, discountPercent, feeCharged: money(baseFee * (1 - discountPercent / 100)) };
  });
}

const validChildren = (v: any): any[] | null => (Array.isArray(v) && v.length > 0 ? v : null);

programsRouter.post('/program-registrations/quote', authorize(), h(async (req, res) => {
  const children = validChildren(req.body?.children);
  if (!children) { res.status(400).send('Add at least one child to get a quote.'); return; }
  let lines: QuoteLine[];
  try { lines = await computeQuote(toInt(req.body.programTermId), children); }
  catch (e) { if (e instanceof QuoteError) { res.status(400).send(e.message); return; } throw e; }
  const dto = lines.map(l => ({
    firstName: l.input.firstName, lastName: l.input.lastName, childPositionInFamily: l.position,
    baseFee: l.baseFee, discountPercent: l.discountPercent, feeCharged: l.feeCharged,
  }));
  res.json({ lines: dto, totalAmount: money(dto.reduce((s, l) => s + l.feeCharged, 0)) });
}));

programsRouter.post('/program-registrations/create-intent', authorize(), h(async (req, res) => {
  const children = validChildren(req.body?.children);
  if (!children) { res.status(400).send('Add at least one child to register.'); return; }
  const memberId = req.user!.memberId;
  if (memberId === null) { res.status(400).send("Your login isn't linked to a member/household record yet. Contact the office."); return; }
  const member: any = await queryOne('SELECT * FROM members WHERE id = ?', [memberId]);
  if (!member) { res.status(400).send('Member record not found.'); return; }

  let lines: QuoteLine[];
  const termId = toInt(req.body.programTermId);
  try { lines = await computeQuote(termId, children); }
  catch (e) { if (e instanceof QuoteError) { res.status(400).send(e.message); return; } throw e; }
  const total = money(lines.reduce((s, l) => s + l.feeCharged, 0));

  const batchId = await withTx(async conn => {
    const bid = await insert('program_registration_batches', {
      programTermId: termId, householdId: member.householdId, registeredByMemberId: member.id, totalAmount: total,
      status: 'Pending', createdAtUtc: new Date(),
    }, conn);
    for (const l of lines)
      await insert('program_registration_children', {
        batchId: bid, programTermId: termId, firstName: l.input.firstName ?? '', lastName: l.input.lastName ?? '',
        dateOfBirth: parseDateOnly(l.input.dateOfBirth), programGroup: l.input.programGroup ?? '',
        allergiesOrNotes: l.input.allergiesOrNotes ?? null, childPositionInFamily: l.position,
        baseFee: l.baseFee, discountPercentApplied: l.discountPercent, feeCharged: l.feeCharged,
      }, conn);
    return bid;
  });
  const org: any = await getOrgSettings();
  const intent = await stripeService.createPaymentIntent(total, org.currency ?? 'aud', member.email, { registrationBatchId: String(batchId) });
  await update('program_registration_batches', batchId, { stripePaymentIntentId: intent.id });
  res.json({ clientSecret: intent.client_secret, batchId, totalAmount: total });
}));

async function batchDtos(where: string, params: any[]) {
  const batches = await query(
    `SELECT b.*, t.name AS termName, hh.householdName, CONCAT(m.firstName, ' ', m.lastName) AS registeredByName
       FROM program_registration_batches b
       LEFT JOIN program_terms t ON t.id = b.programTermId
       LEFT JOIN households hh ON hh.id = b.householdId
       LEFT JOIN members m ON m.id = b.registeredByMemberId
       ${where} ORDER BY b.createdAtUtc DESC, b.id DESC`, params);
  if (!batches.length) return [];
  const kids = await query('SELECT * FROM program_registration_children WHERE batchId IN (?) ORDER BY childPositionInFamily, id', [batches.map(b => b.id)]);
  return batches.map(b => ({
    id: b.id, programTermName: b.termName ?? '', householdName: b.householdName ?? '', registeredByName: b.registeredByName ?? '',
    totalAmount: b.totalAmount, status: b.status, createdAtUtc: b.createdAtUtc, paidAtUtc: b.paidAtUtc,
    children: kids.filter(k => k.batchId === b.id).map(k => ({
      id: k.id, firstName: k.firstName, lastName: k.lastName, dateOfBirth: k.dateOfBirth, programGroup: k.programGroup,
      childPositionInFamily: k.childPositionInFamily, baseFee: k.baseFee, discountPercentApplied: k.discountPercentApplied, feeCharged: k.feeCharged,
    })),
  }));
}

programsRouter.get('/program-registrations/mine', authorize(), h(async (req, res) => {
  const memberId = req.user!.memberId;
  if (memberId === null) { res.json([]); return; }
  const member: any = await queryOne('SELECT householdId FROM members WHERE id = ?', [memberId]);
  if (!member) { res.json([]); return; }
  res.json(await batchDtos('WHERE b.householdId = ?', [member.householdId]));
}));

programsRouter.get('/program-registrations', authorize(...STAFF), h(async (req, res) => {
  const termId = toInt(req.query.termId);
  res.json(await batchDtos(termId !== null ? 'WHERE b.programTermId = ?' : '', termId !== null ? [termId] : []));
}));
