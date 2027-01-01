import { Router } from 'express';
import { exec, insert, query, queryOne, update, withTx } from '../db';
import { authorize } from '../auth';
import { audit } from '../services/audit';
import { sendNotification, RecipientInput } from '../services/notifications';
import { getOrgSettings } from './settings';
import { blankToNull, dateOnly, formatLongDate, h, htmlEscape, intParams, isBlank, parseDateOnly, toInt } from '../util';

// Weekly refreshment roster: which family brings the break-time refreshments each Sunday.
// Staff generate a fair rotation, adjust it by hand, swap families and send reminders.
export const refreshmentsRouter = Router();
intParams(refreshmentsRouter, 'id');
const STAFF = ['Admin', 'ProgramCoordinator'];
const STATUSES = ['Scheduled', 'Confirmed', 'Done', 'Needs cover'];

const rosterSql = `SELECT r.*, e.guardian1Name, e.guardian1Phone, e.guardian1Email, e.guardian2Name, e.guardian2Phone, e.guardian2Email
  FROM refreshment_roster r LEFT JOIN program_enrolments e ON e.id = r.enrolmentId`;

async function childNames(enrolmentIds: number[]) {
  if (!enrolmentIds.length) return new Map<number, string>();
  const rows: any[] = await query('SELECT programEnrolmentId AS eid, givenNames, familyName FROM program_enrolment_children WHERE programEnrolmentId IN (?) ORDER BY position', [enrolmentIds]);
  const m = new Map<number, string[]>();
  for (const r of rows) m.set(r.eid, [...(m.get(r.eid) ?? []), `${r.givenNames} ${r.familyName}`]);
  return new Map([...m].map(([k, v]) => [k, v.join(', ')]));
}

const toDto = (r: any, kids: Map<number, string>) => ({
  id: r.id, programTermId: r.programTermId, sessionDate: r.sessionDate, enrolmentId: r.enrolmentId, status: r.status, notes: r.notes,
  familyName: r.guardian1Name ?? null, guardian2Name: r.guardian2Name ?? null, phone: r.guardian1Phone ?? r.guardian2Phone ?? null,
  email: r.guardian1Email ?? r.guardian2Email ?? null, children: r.enrolmentId ? kids.get(r.enrolmentId) ?? '' : '',
  reminderSentAtUtc: r.reminderSentAtUtc ? new Date(r.reminderSentAtUtc).toISOString() : null,
});

async function listFor(termId: number) {
  const rows = await query(`${rosterSql} WHERE r.programTermId = ? ORDER BY r.sessionDate, r.id`, [termId]);
  const kids = await childNames([...new Set(rows.map((r: any) => r.enrolmentId).filter(Boolean))] as number[]);
  return rows.map((r: any) => toDto(r, kids));
}

const addDays = (d: string, n: number) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

// ---------- parent view: my family's duty dates ----------
refreshmentsRouter.get('/mine', authorize(), h(async (req, res) => {
  const email = String(req.user!.email ?? '').toLowerCase();
  if (!email) { res.json([]); return; }
  const rows = await query(`${rosterSql} WHERE r.sessionDate >= ? AND (LOWER(e.guardian1Email) = ? OR LOWER(e.guardian2Email) = ?) ORDER BY r.sessionDate`, [dateOnly(), email, email]);
  res.json(rows.map((r: any) => ({ id: r.id, sessionDate: r.sessionDate, status: r.status, notes: r.notes })));
}));

refreshmentsRouter.use(authorize(...STAFF, 'Secretary'));

refreshmentsRouter.get('/', h(async (req, res) => {
  const termId = toInt(req.query.programTermId);
  if (termId === null || !(await queryOne('SELECT id FROM program_terms WHERE id = ?', [termId]))) { res.status(400).send('Choose a valid program year.'); return; }
  res.json(await listFor(termId));
}));

// Fills every Sunday in the term that has fewer than "familiesPerWeek" families, always choosing the
// family that has done the fewest turns so far (and not the same family two weeks running).
refreshmentsRouter.post('/generate', authorize(...STAFF), h(async (req, res) => {
  const b = req.body ?? {};
  const term: any = await queryOne('SELECT * FROM program_terms WHERE id = ?', [toInt(b.programTermId)]);
  if (!term) { res.status(400).send('Choose a valid program year.'); return; }
  const start = parseDateOnly(b.startDate) ?? String(term.startDate).slice(0, 10);
  const end = parseDateOnly(b.endDate) ?? String(term.endDate).slice(0, 10);
  if (end < start) { res.status(400).send('The end date is before the start date.'); return; }
  const perWeek = Math.min(4, Math.max(1, toInt(b.familiesPerWeek) ?? 1));
  const weekday = toInt(b.weekday) ?? new Date(String(term.startDate).slice(0, 10) + 'T00:00:00Z').getUTCDay();
  if (weekday < 0 || weekday > 6) { res.status(400).send('Weekday must be 0 (Sunday) to 6 (Saturday).'); return; }
  const skip = new Set((Array.isArray(b.skipDates) ? b.skipDates : []).map((d: any) => parseDateOnly(d)).filter(Boolean));

  const families: any[] = await query(`SELECT id, guardian1Name FROM program_enrolments WHERE programTermId = ? AND status <> 'Withdrawn' ORDER BY id`, [term.id]);
  if (!families.length) { res.status(400).send('There are no enrolled families for this program year yet.'); return; }

  // first matching weekday on or after start
  let d = start;
  while (new Date(d + 'T00:00:00Z').getUTCDay() !== weekday) d = addDays(d, 1);
  const dates: string[] = [];
  for (; d <= end; d = addDays(d, 7)) if (!skip.has(d)) dates.push(d);

  const added = await withTx(async conn => {
    const existing: any[] = await query('SELECT sessionDate, enrolmentId FROM refreshment_roster WHERE programTermId = ?', [term.id], conn);
    const turns = new Map<number, number>(families.map(f => [f.id, 0]));
    for (const r of existing) if (r.enrolmentId && turns.has(r.enrolmentId)) turns.set(r.enrolmentId, turns.get(r.enrolmentId)! + 1);
    const byDate = new Map<string, number[]>();
    for (const r of existing) byDate.set(String(r.sessionDate).slice(0, 10), [...(byDate.get(String(r.sessionDate).slice(0, 10)) ?? []), r.enrolmentId]);
    let count = 0, previousWeek: number[] = [];
    for (const date of dates) {
      const here = byDate.get(date) ?? [];
      const picked = [...here];
      while (picked.length < perWeek) {
        const choices = families.filter(f => !picked.includes(f.id)).sort((x, y) =>
          (previousWeek.includes(x.id) ? 1 : 0) - (previousWeek.includes(y.id) ? 1 : 0) || turns.get(x.id)! - turns.get(y.id)! || x.id - y.id);
        const f = choices[0];
        if (!f) break;
        picked.push(f.id); turns.set(f.id, turns.get(f.id)! + 1);
        await insert('refreshment_roster', { programTermId: term.id, sessionDate: date, enrolmentId: f.id, status: 'Scheduled', createdAtUtc: new Date() }, conn);
        count++;
      }
      previousWeek = picked;
    }
    return count;
  });
  await audit(req, 'Roster.Generate', 'ProgramTerm', term.id, `Added=${added}, PerWeek=${perWeek}`);
  res.json({ added, rows: await listFor(term.id) });
}));

refreshmentsRouter.post('/', authorize(...STAFF), h(async (req, res) => {
  const b = req.body ?? {};
  const term: any = await queryOne('SELECT id FROM program_terms WHERE id = ?', [toInt(b.programTermId)]);
  const date = parseDateOnly(b.sessionDate);
  if (!term || !date) { res.status(400).send('Choose a program year and a date.'); return; }
  const eid = toInt(b.enrolmentId);
  if (eid !== null && !(await queryOne('SELECT id FROM program_enrolments WHERE id = ? AND programTermId = ?', [eid, term.id]))) { res.status(400).send('That family is not enrolled for this program year.'); return; }
  const id = await insert('refreshment_roster', { programTermId: term.id, sessionDate: date, enrolmentId: eid, status: 'Scheduled', notes: blankToNull(b.notes), createdAtUtc: new Date() });
  res.json((await listFor(term.id)).find(r => r.id === id));
}));

refreshmentsRouter.put('/:id', authorize(...STAFF), h(async (req, res) => {
  const row: any = await queryOne('SELECT * FROM refreshment_roster WHERE id = ?', [req.params.id]);
  if (!row) { res.status(404).end(); return; }
  const b = req.body ?? {}, data: any = {};
  if ('enrolmentId' in b) {
    const eid = toInt(b.enrolmentId);
    if (eid !== null && !(await queryOne('SELECT id FROM program_enrolments WHERE id = ? AND programTermId = ?', [eid, row.programTermId]))) { res.status(400).send('That family is not enrolled for this program year.'); return; }
    data.enrolmentId = eid; data.reminderSentAtUtc = null;
  }
  if ('status' in b) { if (!STATUSES.includes(b.status)) { res.status(400).send('Invalid status.'); return; } data.status = b.status; }
  if ('notes' in b) data.notes = blankToNull(b.notes);
  if ('sessionDate' in b) { const d = parseDateOnly(b.sessionDate); if (!d) { res.status(400).send('Invalid date.'); return; } data.sessionDate = d; }
  if (Object.keys(data).length) await update('refreshment_roster', row.id, data);
  res.json((await listFor(row.programTermId)).find(r => r.id === row.id));
}));

refreshmentsRouter.post('/:id/swap', authorize(...STAFF), h(async (req, res) => {
  const a: any = await queryOne('SELECT * FROM refreshment_roster WHERE id = ?', [req.params.id]);
  const c: any = await queryOne('SELECT * FROM refreshment_roster WHERE id = ?', [toInt(req.body?.withId)]);
  if (!a || !c || a.programTermId !== c.programTermId) { res.status(400).send('Choose two rows from the same program year.'); return; }
  await withTx(async conn => {
    await update('refreshment_roster', a.id, { enrolmentId: c.enrolmentId, reminderSentAtUtc: null }, conn);
    await update('refreshment_roster', c.id, { enrolmentId: a.enrolmentId, reminderSentAtUtc: null }, conn);
  });
  await audit(req, 'Roster.Swap', 'RefreshmentRoster', a.id, `With=${c.id}`);
  res.json(await listFor(a.programTermId));
}));

refreshmentsRouter.delete('/:id', authorize(...STAFF), h(async (req, res) => {
  if (!(await queryOne('SELECT id FROM refreshment_roster WHERE id = ?', [req.params.id]))) { res.status(404).end(); return; }
  await exec('DELETE FROM refreshment_roster WHERE id = ?', [req.params.id]);
  res.status(204).end();
}));

async function remindOne(req: any, row: any, channel: any): Promise<{ sent: boolean; reason?: string }> {
  if (!row.enrolmentId) return { sent: false, reason: 'No family assigned.' };
  const recipients: RecipientInput[] = [];
  if (!isBlank(row.guardian1Email) || !isBlank(row.guardian1Phone)) recipients.push({ name: row.guardian1Name, email: row.guardian1Email, phone: row.guardian1Phone });
  if (!isBlank(row.guardian2Name) && (!isBlank(row.guardian2Email) || !isBlank(row.guardian2Phone))) recipients.push({ name: row.guardian2Name, email: row.guardian2Email, phone: row.guardian2Phone });
  if (!recipients.length) return { sent: false, reason: 'No email or phone on file.' };
  const org: any = await getOrgSettings();
  const when = formatLongDate(String(row.sessionDate).slice(0, 10));
  const label = org.programsLabel || 'Sunday School';
  await sendNotification({
    category: 'General', channel, subject: `Refreshment duty on ${when}`,
    body: `<p>Dear ${htmlEscape(row.guardian1Name)},</p><p>It is your family's turn to provide the break-time refreshments at ${htmlEscape(label)} on <strong>${htmlEscape(when)}</strong>.</p>` +
      (row.notes ? `<p>${htmlEscape(row.notes)}</p>` : '') +
      `<p>If you cannot make it, please tell us as soon as you can so we can arrange a swap. Thank you!</p><p>${htmlEscape(org.name)}</p>`,
    adHocRecipients: recipients, sentByUserId: req.user!.id });
  await update('refreshment_roster', row.id, { reminderSentAtUtc: new Date() });
  return { sent: true };
}

const channelOf = (v: any) => (['Email', 'Sms', 'Both'].includes(v) ? v : 'Email');

refreshmentsRouter.post('/:id/remind', authorize(...STAFF), h(async (req, res) => {
  const row: any = await queryOne(`${rosterSql} WHERE r.id = ?`, [req.params.id]);
  if (!row) { res.status(404).end(); return; }
  const r = await remindOne(req, row, channelOf(req.body?.channel));
  if (!r.sent) { res.status(400).send(r.reason); return; }
  await audit(req, 'Roster.Remind', 'RefreshmentRoster', row.id, `Date=${row.sessionDate}`);
  res.json({ sent: 1 });
}));

// Reminds every family whose turn is in the next N days and who have not been reminded yet.
refreshmentsRouter.post('/remind-upcoming', authorize(...STAFF), h(async (req, res) => {
  const termId = toInt(req.body?.programTermId);
  const days = Math.min(30, Math.max(1, toInt(req.body?.days) ?? 7));
  const rows = await query(`${rosterSql} WHERE r.programTermId = ? AND r.sessionDate >= ? AND r.sessionDate <= ? AND r.reminderSentAtUtc IS NULL AND r.enrolmentId IS NOT NULL ORDER BY r.sessionDate`,
    [termId, dateOnly(), addDays(dateOnly(), days)]);
  let sent = 0; const skipped: string[] = [];
  for (const row of rows) { const r = await remindOne(req, row, channelOf(req.body?.channel)); if (r.sent) sent++; else skipped.push(`${row.guardian1Name}: ${r.reason}`); }
  await audit(req, 'Roster.RemindUpcoming', 'ProgramTerm', termId ?? 0, `Sent=${sent}, Skipped=${skipped.length}`);
  res.json({ sent, skipped });
}));
