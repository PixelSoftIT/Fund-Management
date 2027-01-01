import { Router } from 'express';
import { exec, insert, query, queryOne, scalar, update, withTx } from '../db';
import { authorize } from '../auth';
import { audit } from '../services/audit';
import { numberForFamily, assignStudentCodes } from '../services/membership';
import { blankToNull, dateOnly, h, intParams, isBlank, toInt, parseDateOnly } from '../util';
import { findLifeMember } from '../services/lifeMembers';
import { config } from '../config';
import { stripeService } from '../services/stripe';
import { getOrgSettings } from './settings';
import { childData, copyToTerm, enrolmentData, feeFor, load, syncHousehold, toDto, validate } from './enrolments';

// Parents enrol their own children (reached from the QR poster), add a child later, or renew for a new year.
// A parent only ever sees and changes forms where they are Guardian 1 or Guardian 2 (matched by sign-in email).
// Office-only details (fee payments, office comment, classes) are never changed from here.
export const myEnrolmentsRouter = Router();
intParams(myEnrolmentsRouter, 'id');
myEnrolmentsRouter.use(authorize());

const emailOf = (req: any) => String(req.user?.email ?? '').trim().toLowerCase();

async function owned(req: any, id: number) {
  const e: any = await queryOne('SELECT id FROM program_enrolments WHERE id = ? AND (createdByUserId = ? OR LOWER(guardian1Email) = ? OR LOWER(guardian2Email) = ?)', [id, req.user?.id ?? 0, emailOf(req), emailOf(req)]);
  return e ? load(e.id) : undefined;
}

// What a parent sees: the form without office-only notes.
function parentDto(e: any, fee: any) {
  const { officeComment, ...rest } = toDto(e, fee) as any;
  return rest;
}

const openTerm = (id: number | null) => (id ? queryOne('SELECT id, name FROM program_terms WHERE id = ? AND isOpenForRegistration = 1', [id]) : undefined);

myEnrolmentsRouter.get('/terms', h(async (_req, res) => {
  res.json(await query('SELECT id, name, startDate, endDate FROM program_terms WHERE isOpenForRegistration = 1 ORDER BY startDate DESC, id DESC'));
}));

myEnrolmentsRouter.get('/', h(async (req, res) => {
  const ids: any[] = await query('SELECT id FROM program_enrolments WHERE createdByUserId = ? OR LOWER(guardian1Email) = ? OR LOWER(guardian2Email) = ? ORDER BY id DESC', [req.user?.id ?? 0, emailOf(req), emailOf(req)]);
  const out = [];
  for (const r of ids) { const e = await load(r.id); out.push(parentDto(e, await feeFor(e.programTermId))); }
  res.json(out);
}));

function needAgreement(r: any): string | null {
  if (r.agreementAccepted !== true) return 'Please tick the agreement box to confirm the details are correct and you accept the code of conduct.';
  if (isBlank(r.agreementName)) return 'Please type your full name to sign the agreement.';
  return null;
}

// Only fields a parent may set; everything else comes from the server.
function parentBody(r: any, extra: Record<string, any>) {
  const pick = (k: string) => r[k];
  return {
    guardian1Name: pick('guardian1Name'), guardian1Phone: pick('guardian1Phone'), guardian1Email: pick('guardian1Email'),
    guardian2Name: pick('guardian2Name'), guardian2Phone: pick('guardian2Phone'), guardian2Email: pick('guardian2Email'),
    homeAddress: pick('homeAddress'), suburb: pick('suburb'), postcode: pick('postcode'),
    guardiansSameAddress: r.guardiansSameAddress === false ? false : true,
    guardian2Address: pick('guardian2Address'), guardian2Suburb: pick('guardian2Suburb'), guardian2Postcode: pick('guardian2Postcode'),
    emergencyContactName: pick('emergencyContactName'), emergencyContactMobile: pick('emergencyContactMobile'), emergencyContactRelationship: pick('emergencyContactRelationship'),
    emergencyContact2Name: pick('emergencyContact2Name'), emergencyContact2Mobile: pick('emergencyContact2Mobile'), emergencyContact2Relationship: pick('emergencyContact2Relationship'),
    agreementAccepted: r.agreementAccepted === true, agreementName: pick('agreementName'), agreementDate: dateOnly(),
    children: Array.isArray(r.children) ? r.children : [],
    ...extra,
  };
}

myEnrolmentsRouter.post('/', h(async (req, res) => {
  const termId = toInt(req.body?.programTermId);
  if (!(await openTerm(termId))) { res.status(400).send('Choose a program year that is open for enrolment.'); return; }
  // Guardian 1's email is typed on the form (not taken from the login), so one login can register two people separately.
  const email = String(req.body?.guardian1Email ?? '').trim().toLowerCase();
  if (!email) { res.status(400).send('Guardian 1 email is required.'); return; }
  if (String(req.body?.guardian2Email ?? '').trim().toLowerCase() === email) { res.status(400).send('Guardian 1 and Guardian 2 need different email addresses.'); return; }
  const dup: any = await queryOne('SELECT id FROM program_enrolments WHERE programTermId = ? AND LOWER(guardian1Email) = ? LIMIT 1', [termId, email]);
  if (dup) { res.status(409).json({ message: 'A form for that email address already exists for that year. Open it from the list to add a child or change details.', existingId: dup.id }); return; }
  // The same person must not get a second membership number: a mobile number already used by one of your forms this year is refused.
  const digits = (s: any) => String(s ?? '').replace(/\D/g, '');
  const myPhone = digits(req.body?.guardian1Phone);
  if (myPhone.length >= 8) {
    const mine: any[] = await query('SELECT id, guardian1Phone FROM program_enrolments WHERE programTermId = ? AND (createdByUserId = ? OR LOWER(guardian1Email) = ?)', [termId, req.user!.id, emailOf(req)]);
    const same = mine.find(m => digits(m.guardian1Phone) === myPhone);
    if (same) { res.status(409).json({ message: 'You already have a form for this year with that mobile number, so this looks like the same person. Open that form from the list instead. A second guardian needs their own mobile number.', existingId: same.id }); return; }
  }
  const r: any = parentBody(req.body ?? {}, {
    programTermId: termId, status: 'Submitted', guardian1Email: email, enrolledBy: 'Parent (online)',
    membershipFeePaid: false, activityFeePaid: false, officeComment: null, lifeMembershipNumber: null, memberType: null,
  });
  const err = validate(r) ?? needAgreement(r);
  if (err) { res.status(400).send(err); return; }
  const id = await withTx(async conn => {
    const lm = await findLifeMember({ emails: [email, r.guardian2Email] }); if (lm) r.lifeMembershipNumber = lm.lifeMemberNumber;
    const membershipNumber = await numberForFamily(conn, { email });
    const eid = await insert('program_enrolments', { ...enrolmentData(r), membershipNumber, createdAtUtc: new Date(), createdByUserId: req.user!.id }, conn);
    const kids = r.children.map((c: any) => ({ ...c, dateOfBirth: parseDateOnly(c.dateOfBirth) }));
    const codes = await assignStudentCodes(conn, [], kids, { programTermId: termId!, onlyFamilyEmails: [email] });
    for (let i = 0; i < kids.length; i++) {
      const known = await scalar('SELECT id FROM program_enrolment_children WHERE studentCode = ? LIMIT 1', [codes[i]], conn);
      await insert('program_enrolment_children', childData({ ...r.children[i], studentStatus: known ? 'Existing' : 'New', dhammaSchoolClass: null, sinhalaSchoolClass: null }, i + 1, eid, codes[i]), conn);
    }
    return eid;
  });
  await syncHousehold(id);
  const saved = await load(id);
  await audit(req, 'Enrolment.ParentCreate', 'ProgramEnrolment', id, `Family=${saved.guardian1Name}, Children=${saved.children.length}`);
  res.json(parentDto(saved, await feeFor(saved.programTermId)));
}));

myEnrolmentsRouter.put('/:id', h(async (req, res) => {
  const id = Number(req.params.id);
  const prior = await owned(req, id);
  if (!prior) { res.status(404).end(); return; }
  if (prior.status === 'Withdrawn') { res.status(403).send('This enrolment has been withdrawn. Please contact the office.'); return; }
  const r: any = parentBody(req.body ?? {}, {
    programTermId: prior.programTermId, status: 'Submitted', householdId: prior.householdId, contactId: prior.contactId,
    guardian1Email: prior.guardian1Email ?? emailOf(req), enrolledBy: prior.enrolledBy,
    membershipFeePaid: prior.membershipFeePaid === true || prior.membershipFeePaid === 1, membershipFeePaidDate: prior.membershipFeePaidDate,
    activityFeePaid: prior.activityFeePaid === true || prior.activityFeePaid === 1, activityFeePaidDate: prior.activityFeePaidDate,
    officeComment: prior.officeComment, lifeMembershipNumber: prior.lifeMembershipNumber, memberType: prior.memberType,
  });
  const err = validate(r) ?? needAgreement(r);
  if (err) { res.status(400).send(err); return; }
  const emails = [prior.guardian1Email, prior.guardian2Email, emailOf(req)].filter(Boolean).map((x: string) => x.toLowerCase());
  await withTx(async conn => {
    await update('program_enrolments', id, { ...enrolmentData(r), membershipNumber: prior.membershipNumber, updatedAtUtc: new Date() }, conn);
    const prevKids: any[] = await query('SELECT * FROM program_enrolment_children WHERE programEnrolmentId = ?', [id], conn);
    const kids = r.children.map((c: any) => ({ ...c, keepCode: blankToNull(c.studentCode), dateOfBirth: parseDateOnly(c.dateOfBirth) }));
    const codes = await assignStudentCodes(conn, prevKids, kids, { programTermId: prior.programTermId, enrolmentId: id, onlyFamilyEmails: emails });
    await exec('DELETE FROM program_enrolment_children WHERE programEnrolmentId = ?', [id], conn);
    for (let i = 0; i < kids.length; i++) {
      const was = prevKids.find(p => p.studentCode === codes[i]);
      const known = was ?? (await queryOne('SELECT id FROM program_enrolment_children WHERE studentCode = ? LIMIT 1', [codes[i]], conn));
      await insert('program_enrolment_children', childData({
        ...r.children[i], studentStatus: was?.studentStatus ?? (known ? 'Existing' : 'New'),
        dhammaSchoolClass: was?.dhammaSchoolClass ?? null, sinhalaSchoolClass: was?.sinhalaSchoolClass ?? null,
      }, i + 1, id, codes[i]), conn);
    }
  });
  await syncHousehold(id);
  const saved = await load(id);
  await audit(req, 'Enrolment.ParentUpdate', 'ProgramEnrolment', id, `Family=${saved.guardian1Name}, Children=${saved.children.length}`);
  res.json(parentDto(saved, await feeFor(saved.programTermId)));
}));

myEnrolmentsRouter.post('/:id/renew', h(async (req, res) => {
  const src = await owned(req, Number(req.params.id));
  if (!src) { res.status(404).end(); return; }
  const termId = toInt(req.body?.programTermId);
  if (!(await openTerm(termId))) { res.status(400).send('Choose a program year that is open for enrolment.'); return; }
  if (termId === src.programTermId) { res.status(400).send('Choose a different program year from the one being renewed.'); return; }
  const dup: any = await queryOne('SELECT id FROM program_enrolments WHERE programTermId = ? AND (LOWER(guardian1Email) = ? OR LOWER(guardian2Email) = ?) LIMIT 1', [termId, emailOf(req), emailOf(req)]);
  if (dup) { res.status(409).json({ message: 'You already have an enrolment for that year.', existingId: dup.id }); return; }
  const id = await copyToTerm(src, termId!, req.user!, 'Parent (online)');
  const saved = await load(id);
  await audit(req, 'Enrolment.ParentRenew', 'ProgramEnrolment', id, `From=${src.id}, Children=${saved.children.length}`);
  res.json(parentDto(saved, await feeFor(saved.programTermId)));
}));

// ---- Paying the enrolment fees online ----
// The amounts always come from the server (fee schedule and number of children), never from the browser.
const payableAmounts = (e: any, fee: any) => {
  const dto: any = toDto(e, fee);
  const paid = (v: any) => v === true || v === 1;
  const membership = paid(e.membershipFeePaid) ? 0 : Number(dto.membershipFeeDue) || 0;
  const activity = paid(e.activityFeePaid) ? 0 : Number(dto.activityFeeDue) || 0;
  return { membership, activity, total: Math.round((membership + activity) * 100) / 100 };
};

myEnrolmentsRouter.get('/pay-config', h(async (_req, res) => {
  res.json({ onlinePaymentAvailable: !!config.stripe.secretKey });
}));

myEnrolmentsRouter.post('/:id/pay', h(async (req, res) => {
  const e = await owned(req, Number(req.params.id));
  if (!e) { res.status(404).end(); return; }
  if (e.status === 'Withdrawn') { res.status(403).send('This enrolment has been withdrawn. Please contact the office.'); return; }
  if (!config.stripe.secretKey) { res.status(503).send('Online payment is not available yet. Please pay at the office.'); return; }
  const fee = await feeFor(e.programTermId);
  const due = payableAmounts(e, fee);
  if (!(due.total > 0)) { res.status(400).send('There is nothing left to pay on this enrolment.'); return; }
  const paymentId = await insert('enrolment_payments', {
    programEnrolmentId: e.id, membershipAmount: due.membership, activityAmount: due.activity, totalAmount: due.total,
    status: 'Pending', payerEmail: emailOf(req), createdAtUtc: new Date(),
  });
  const org: any = await getOrgSettings();
  const intent = await stripeService.createPaymentIntent(due.total, org.currency ?? 'aud', emailOf(req),
    { enrolmentPaymentId: String(paymentId), programEnrolmentId: String(e.id) });
  await update('enrolment_payments', paymentId, { stripePaymentIntentId: intent.id });
  await audit(req, 'Enrolment.PayStart', 'ProgramEnrolment', e.id, `Amount=${due.total}`);
  res.json({ clientSecret: intent.client_secret, paymentId, membershipAmount: due.membership, activityAmount: due.activity, totalAmount: due.total });
}));
