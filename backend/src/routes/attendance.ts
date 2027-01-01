import { Router } from 'express';
import { exec, insert, query, queryOne, update } from '../db';
import { authorize } from '../auth';
import { audit } from '../services/audit';
import { pdfService } from '../services/pdf';
import { getOrgSettings } from './settings';
import { csvRow, dateOnly, h, isBlank, parseDateOnly, toInt } from '../util';

// Sunday School attendance. A child is marked present by scanning the barcode on their card
// (phone, tablet or computer camera, or a keyboard-style scanner), or ticked by hand.
export const attendanceRouter = Router();
attendanceRouter.use(authorize('Admin', 'ProgramCoordinator', 'Secretary'));

const classOf = (c: any) => [c.dhammaSchoolClass, c.sinhalaSchoolClass].filter(Boolean).join(' / ');

const NO_CLASS = 'No class assigned';
const classesOf = (c: any): string[] => { const l = [c.dhammaSchoolClass, c.sinhalaSchoolClass].filter((x: any) => !isBlank(x)).map((x: any) => String(x).trim()); return l.length ? l : [NO_CLASS]; };
const inClass = (c: any, name: string) => classesOf(c).includes(name);
const classNames = (kids: any[]) => [...new Set(kids.flatMap(classesOf))].sort((a, b) => (a === NO_CLASS ? 1 : b === NO_CLASS ? -1 : a.localeCompare(b)));

const childSql = `SELECT c.*, e.programTermId, e.status AS enrolmentStatus, e.guardian1Name
  FROM program_enrolment_children c JOIN program_enrolments e ON e.id = c.programEnrolmentId`;

async function termFor(req: any) {
  const id = toInt(req.query.programTermId ?? req.body?.programTermId);
  if (id !== null) return queryOne('SELECT * FROM program_terms WHERE id = ?', [id]);
  return queryOne('SELECT * FROM program_terms WHERE isActive = 1 ORDER BY startDate DESC, id DESC LIMIT 1');
}

async function sessionFor(termId: number, date: string, create: boolean): Promise<number | null> {
  const s: any = await queryOne('SELECT id FROM attendance_sessions WHERE programTermId = ? AND sessionDate = ? ORDER BY id LIMIT 1', [termId, date]);
  if (s) return s.id;
  if (!create) return null;
  return insert('attendance_sessions', { programTermId: termId, sessionDate: date, createdAtUtc: new Date() });
}

const summary = (c: any) => ({
  studentCode: c.studentCode, name: `${c.givenNames} ${c.familyName}`, className: classOf(c), yearLevel: c.yearLevel ?? '',
  family: c.guardian1Name,
  medicalAlert: c.hasMedicalCondition ? (c.medicalCondition || 'Medical condition') : null,
  medicalPlanNotes: c.hasMedicalCondition ? c.medicalPlanNotes ?? null : null,
  medication: c.onMedication ? (c.medicationDetails || 'On medication') : null,
  photoConsent: !!c.consentPhotos,
});

// Called each time a barcode is read.
attendanceRouter.post('/scan', h(async (req, res) => {
  const code = String(req.body?.code ?? '').trim().toUpperCase();
  if (!code) { res.status(400).json({ result: 'Invalid', message: 'No code was read.' }); return; }
  const date = parseDateOnly(req.body?.sessionDate) ?? dateOnly();
  const c: any = await queryOne(`${childSql} WHERE c.studentCode = ? ORDER BY c.id DESC LIMIT 1`, [code]);
  if (!c) { res.status(404).json({ result: 'Unknown', message: `No student has code ${code}.` }); return; }
  if (c.enrolmentStatus === 'Withdrawn') { res.status(409).json({ result: 'Withdrawn', message: 'This enrolment is withdrawn.', student: summary(c) }); return; }
  const mode = String(req.body?.mode ?? 'in') === 'out' ? 'out' : 'in';
  const sessionId = (await sessionFor(c.programTermId, date, true))!;
  if (mode === 'out') {
    const rec: any = await queryOne('SELECT id, scannedAtUtc, scannedOutAtUtc FROM attendance_records WHERE sessionId = ? AND studentCode = ?', [sessionId, code]);
    const presentNow = ((await queryOne('SELECT COUNT(*) AS n FROM attendance_records WHERE sessionId = ?', [sessionId])) as any).n;
    if (!rec) { res.status(409).json({ result: 'NotCheckedIn', message: 'This child was not checked in today, so there is nothing to pick up.', student: summary(c), presentCount: presentNow }); return; }
    if (rec.scannedOutAtUtc) { res.json({ result: 'AlreadyOut', sessionDate: date, scannedAtUtc: new Date(rec.scannedAtUtc).toISOString(), scannedOutAtUtc: new Date(rec.scannedOutAtUtc).toISOString(), presentCount: presentNow, student: summary(c) }); return; }
    const outAt = new Date();
    await update('attendance_records', rec.id, { scannedOutAtUtc: outAt, outMethod: 'Scan' });
    res.json({ result: 'PickedUp', sessionDate: date, scannedAtUtc: new Date(rec.scannedAtUtc).toISOString(), scannedOutAtUtc: outAt.toISOString(), presentCount: presentNow, student: summary(c) });
    return;
  }
  const existing: any = await queryOne('SELECT scannedAtUtc FROM attendance_records WHERE sessionId = ? AND studentCode = ?', [sessionId, code]);
  let result = 'Recorded', at = new Date();
  if (existing) { result = 'AlreadyScanned'; at = new Date(existing.scannedAtUtc); }
  else await insert('attendance_records', { sessionId, studentCode: code, scannedAtUtc: at, method: 'Scan', recordedByUserId: req.user!.id });
  const presentCount = ((await queryOne('SELECT COUNT(*) AS n FROM attendance_records WHERE sessionId = ?', [sessionId])) as any).n;
  res.json({ result, sessionDate: date, scannedAtUtc: at.toISOString(), presentCount, student: summary(c) });
}));

// Tick or untick a child by hand (forgot card, scanner trouble, scanned by mistake).
attendanceRouter.post('/manual', h(async (req, res) => {
  const code = String(req.body?.studentCode ?? '').trim().toUpperCase();
  const date = parseDateOnly(req.body?.sessionDate) ?? dateOnly();
  const c: any = await queryOne(`${childSql} WHERE c.studentCode = ? ORDER BY c.id DESC LIMIT 1`, [code]);
  if (!c) { res.status(404).send('Unknown student.'); return; }
  const sessionId = (await sessionFor(c.programTermId, date, true))!;
  const existing: any = await queryOne('SELECT id FROM attendance_records WHERE sessionId = ? AND studentCode = ?', [sessionId, code]);
  if (req.body?.present === false) {
    if (existing) await exec('DELETE FROM attendance_records WHERE sessionId = ? AND studentCode = ?', [sessionId, code]);
  } else if (!existing) {
    await insert('attendance_records', { sessionId, studentCode: code, scannedAtUtc: new Date(), method: 'Manual', recordedByUserId: req.user!.id });
  }
  await audit(req, 'Attendance.Manual', 'AttendanceSession', sessionId, `Student=${code}, Present=${req.body?.present !== false}, Date=${date}`);
  res.status(204).end();
}));

// Set or clear a pick-up time by hand (forgot to scan the child out).
attendanceRouter.post('/manual-out', h(async (req, res) => {
  const code = String(req.body?.studentCode ?? '').trim().toUpperCase();
  const date = parseDateOnly(req.body?.sessionDate) ?? dateOnly();
  const c: any = await queryOne(`${childSql} WHERE c.studentCode = ? ORDER BY c.id DESC LIMIT 1`, [code]);
  if (!c) { res.status(404).send('Unknown student.'); return; }
  const sessionId = await sessionFor(c.programTermId, date, false);
  const rec: any = sessionId ? await queryOne('SELECT id FROM attendance_records WHERE sessionId = ? AND studentCode = ?', [sessionId, code]) : null;
  if (!rec) { res.status(409).send('This child is not checked in for that day.'); return; }
  const out = req.body?.out !== false;
  await update('attendance_records', rec.id, { scannedOutAtUtc: out ? new Date() : null, outMethod: out ? 'Manual' : null });
  await audit(req, 'Attendance.ManualOut', 'AttendanceSession', sessionId!, `Student=${code}, PickedUp=${out}, Date=${date}`);
  res.status(204).end();
}));

// Everyone enrolled for the term with their attendance on one day.
attendanceRouter.get('/session', h(async (req, res) => {
  const term: any = await termFor(req);
  if (!term) { res.status(400).send('Choose a valid program year.'); return; }
  const date = parseDateOnly(req.query.date) ?? dateOnly();
  const allKids: any[] = await query(`${childSql} WHERE e.programTermId = ? AND e.status <> 'Withdrawn' ORDER BY c.givenNames, c.familyName`, [term.id]);
  const className = String(req.query.className ?? '').trim();
  const kids = className ? allKids.filter(c => inClass(c, className)) : allKids;
  const sessionId = await sessionFor(term.id, date, false);
  const recs: any[] = sessionId ? await query('SELECT studentCode, scannedAtUtc, scannedOutAtUtc, method FROM attendance_records WHERE sessionId = ?', [sessionId]) : [];
  const byCode = new Map(recs.map(r => [r.studentCode, r]));
  const children = kids.map((c: any) => {
    const r = byCode.get(c.studentCode);
    return { ...summary(c), present: !!r, scannedAtUtc: r ? new Date(r.scannedAtUtc).toISOString() : null,
      scannedOutAtUtc: r?.scannedOutAtUtc ? new Date(r.scannedOutAtUtc).toISOString() : null, method: r?.method ?? null };
  });
  res.json({ programTermId: term.id, programTermName: term.name, sessionDate: date, classes: classNames(allKids), className: className || null, total: children.length,
    presentCount: children.filter(c => c.present).length, children });
}));

attendanceRouter.get('/sessions', h(async (req, res) => {
  const term: any = await termFor(req);
  if (!term) { res.status(400).send('Choose a valid program year.'); return; }
  const total = ((await queryOne(`SELECT COUNT(*) AS n FROM program_enrolment_children c JOIN program_enrolments e ON e.id = c.programEnrolmentId
    WHERE e.programTermId = ? AND e.status <> 'Withdrawn'`, [term.id])) as any).n;
  const rows = await query(`SELECT s.sessionDate, COUNT(r.id) AS present FROM attendance_sessions s
    LEFT JOIN attendance_records r ON r.sessionId = s.id WHERE s.programTermId = ? GROUP BY s.sessionDate ORDER BY s.sessionDate DESC`, [term.id]);
  res.json(rows.map((r: any) => ({ sessionDate: r.sessionDate, present: Number(r.present), total })));
}));

// One row per child, one column per day, for the term.
attendanceRouter.get('/report.csv', h(async (req, res) => {
  const term: any = await termFor(req);
  if (!term) { res.status(400).send('Choose a valid program year.'); return; }
  const sessions: any[] = await query('SELECT id, sessionDate FROM attendance_sessions WHERE programTermId = ? ORDER BY sessionDate', [term.id]);
  const dates = [...new Set(sessions.map(s => s.sessionDate))];
  const recs: any[] = sessions.length ? await query('SELECT r.studentCode, s.sessionDate, r.scannedAtUtc, r.scannedOutAtUtc FROM attendance_records r JOIN attendance_sessions s ON s.id = r.sessionId WHERE s.programTermId = ?', [term.id]) : [];
  let tz = String(req.query.tz ?? '');
  try { new Intl.DateTimeFormat('en-GB', { timeZone: tz }); } catch { tz = 'UTC'; }
  const hm = (d: any) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(d));
  const present = new Map(recs.map(r => [`${r.studentCode}|${r.sessionDate}`, `${hm(r.scannedAtUtc)} - ${r.scannedOutAtUtc ? hm(r.scannedOutAtUtc) : ''}`]));
  const kids = await query(`${childSql} WHERE e.programTermId = ? AND e.status <> 'Withdrawn' ORDER BY c.givenNames, c.familyName`, [term.id]);
  const lines = [csvRow('Student code', 'Name', 'Class', 'Family', ...dates, 'Days present', 'Sessions held')]; // each day shows time in - time out (blank out = not picked up yet);
  for (const c of kids) {
    const marks = dates.map(d => present.get(`${c.studentCode}|${d}`) ?? '');
    lines.push(csvRow(c.studentCode, `${c.givenNames} ${c.familyName}`, classOf(c), c.guardian1Name, ...marks, marks.filter(Boolean).length, dates.length));
  }
  res.contentType('text/csv').attachment(`attendance-${term.id}.csv`).send(lines.join('\r\n') + '\r\n');
}));

// Class-wise attendance for a year: one block per class, one row per student, one column per class day.
// format=csv | tsv (paste straight into Google Sheets) | pdf. Optional className, from and to (yyyy-mm-dd).
attendanceRouter.get('/class-report', h(async (req, res) => {
  const term: any = await termFor(req);
  if (!term) { res.status(400).send('Choose a valid program year.'); return; }
  const format = String(req.query.format ?? 'csv').toLowerCase();
  if (!['csv', 'tsv', 'pdf'].includes(format)) { res.status(400).send('Format must be csv, tsv or pdf.'); return; }
  const only = String(req.query.className ?? '').trim();
  const from = parseDateOnly(req.query.from), to = parseDateOnly(req.query.to);
  const sessions: any[] = (await query('SELECT id, sessionDate FROM attendance_sessions WHERE programTermId = ? ORDER BY sessionDate', [term.id]))
    .filter((s: any) => (!from || String(s.sessionDate) >= from) && (!to || String(s.sessionDate) <= to));
  const dates: string[] = [...new Set(sessions.map((s: any) => String(s.sessionDate).slice(0, 10)))] as string[];
  const recs: any[] = sessions.length ? await query(
    `SELECT r.studentCode, s.sessionDate, r.scannedAtUtc, r.scannedOutAtUtc FROM attendance_records r JOIN attendance_sessions s ON s.id = r.sessionId
      WHERE s.programTermId = ? AND s.id IN (${sessions.map(() => '?').join(',')})`, [term.id, ...sessions.map((s: any) => s.id)]) : [];
  let tz = String(req.query.tz ?? '');
  try { new Intl.DateTimeFormat('en-GB', { timeZone: tz }); } catch { tz = 'UTC'; }
  const hm = (d: any) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(d));
  const at = new Map(recs.map(r => [`${r.studentCode}|${String(r.sessionDate).slice(0, 10)}`, `${hm(r.scannedAtUtc)} - ${r.scannedOutAtUtc ? hm(r.scannedOutAtUtc) : ''}`]));
  const kids: any[] = await query(`${childSql} WHERE e.programTermId = ? AND e.status <> 'Withdrawn' ORDER BY c.givenNames, c.familyName`, [term.id]);
  const names = classNames(kids).filter(n => !only || n === only);
  if (only && !names.length) { res.status(404).send('No such class for this year.'); return; }
  const groups = names.map(name => {
    const rows = kids.filter(c => inClass(c, name)).map(c => {
      const marks = dates.map(d => at.get(`${c.studentCode}|${d}`) ?? '');
      return { c, marks, present: marks.filter(Boolean).length };
    });
    return { name, rows, presentByDate: dates.map((_, i) => rows.filter(r => r.marks[i]).length) };
  });
  const org: any = await getOrgSettings();
  const base = `attendance-${String(term.name).replace(/[^A-Za-z0-9]+/g, '-')}${only ? '-' + only.replace(/[^A-Za-z0-9]+/g, '-') : ''}`;
  if (format === 'pdf') {
    const pdf = await pdfService.generateAttendanceReportPdf({
      orgName: org.name, programLabel: org.programsLabel || 'Program', termName: term.name, generatedOn: dateOnly(), dates,
      classes: groups.map(g => ({ name: g.name, presentByDate: g.presentByDate,
        rows: g.rows.map(r => ({ code: r.c.studentCode, name: `${r.c.givenNames} ${r.c.familyName}`, marks: r.marks.map(Boolean), present: r.present, held: dates.length })) })) });
    res.contentType('application/pdf').attachment(`${base}.pdf`).send(pdf); return;
  }
  const row = format === 'tsv' ? (...f: Array<string | number>) => f.map(x => String(x ?? '').replace(/[\t\r\n]+/g, ' ')).join('\t') : csvRow;
  const lines = [row('Program year', 'Class', 'Student code', 'Name', 'Year level', 'Family', ...dates, 'Days present', 'Class days', 'Attendance %')];
  for (const g of groups) for (const r of g.rows)
    lines.push(row(term.name, g.name, r.c.studentCode, `${r.c.givenNames} ${r.c.familyName}`, r.c.yearLevel ?? '', r.c.guardian1Name, ...r.marks, r.present, dates.length, dates.length ? Math.round((100 * r.present) / dates.length) : 0));
  if (format === 'tsv') { res.contentType('text/tab-separated-values').send(lines.join('\n') + '\n'); return; }
  res.contentType('text/csv').attachment(`${base}.csv`).send(lines.join('\r\n') + '\n');
}));

// Printable cards with a Code 128 barcode for each enrolled child (or one family).
attendanceRouter.get('/cards.pdf', h(async (req, res) => {
  const term: any = await termFor(req);
  if (!term) { res.status(400).send('Choose a valid program year.'); return; }
  const enrolmentId = toInt(req.query.enrolmentId);
  const oneCode = String(req.query.studentCode ?? '').trim().toUpperCase();
  // A replacement for a lost card: the same code, printed again. The child's latest enrolment is used.
  const kids = oneCode
    ? await query(`${childSql} WHERE c.studentCode = ? ORDER BY c.id DESC LIMIT 1`, [oneCode])
    : await query(
      `${childSql} WHERE e.programTermId = ? AND e.status <> 'Withdrawn' ${enrolmentId !== null ? 'AND e.id = ?' : ''} ORDER BY e.guardian1Name, c.position`,
      enrolmentId !== null ? [term.id, enrolmentId] : [term.id]);
  if (oneCode && !kids.length) { res.status(404).send('Unknown student code.'); return; }
  const org: any = await getOrgSettings();
  const pdf = await pdfService.generateStudentCardsPdf({
    orgName: org.name, programLabel: org.programsLabel || 'Program', termName: term.name,
    cards: kids.filter((c: any) => !isBlank(c.studentCode)).map((c: any) => ({
      code: c.studentCode, name: `${c.givenNames} ${c.familyName}`, className: classOf(c), yearLevel: c.yearLevel ?? '', family: c.guardian1Name })),
  });
  res.contentType('application/pdf').attachment('student-barcode-cards.pdf').send(pdf);
}));
