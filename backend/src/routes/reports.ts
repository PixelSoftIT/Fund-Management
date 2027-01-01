import { Router, Response } from 'express';
import { query } from '../db';
import { authorize } from '../auth';
import { csvRow, fmtDateTimeMinute, h, toInt } from '../util';

export const reportsRouter = Router();
reportsRouter.use(authorize('Admin', 'Treasurer', 'ProgramCoordinator'));

const stamp = () => new Date().toISOString().slice(0, 10).replace(/-/g, '');
const csvFile = (res: Response, content: string, name: string) =>
  res.contentType('text/csv').attachment(name).send(Buffer.from(content, 'utf8'));
const fixed = (n: number) => Number(n).toFixed(2);
const pct = (n: number) => String(Number(n)); // 10 -> "10", 12.5 -> "12.5"

reportsRouter.get('/funding.csv', authorize('Admin', 'Treasurer'), h(async (req, res) => {
  const where: string[] = []; const p: any[] = [];
  if (req.query.from) { where.push('d.createdAtUtc >= ?'); p.push(new Date(String(req.query.from))); }
  if (req.query.to) { where.push('d.createdAtUtc <= ?'); p.push(new Date(String(req.query.to))); }
  const fundId = toInt(req.query.fundId), projectId = toInt(req.query.projectId);
  if (fundId !== null) { where.push('d.fundId = ?'); p.push(fundId); }
  if (projectId !== null) { where.push('f.projectId = ?'); p.push(projectId); }
  const rows = await query(
    `SELECT d.*, f.name AS fundName, pr.name AS projectName
       FROM donations d LEFT JOIN funds f ON f.id = d.fundId LEFT JOIN projects pr ON pr.id = f.projectId
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY d.createdAtUtc ASC, d.id ASC`, p);

  const lines = [csvRow('Date', 'Donor Name', 'Donor Email', 'Fund', 'Project', 'Amount', 'Currency', 'Status', 'Anonymous', 'Recurring')];
  for (const d of rows)
    lines.push(csvRow(fmtDateTimeMinute(d.createdAtUtc), d.isAnonymous ? 'Anonymous' : d.donorName, d.isAnonymous ? '' : d.donorEmail,
      d.fundName ?? '', d.projectName ?? '', fixed(d.amount), String(d.currency).toUpperCase(), d.status,
      d.isAnonymous ? 'Yes' : 'No', d.isRecurring ? 'Yes' : 'No'));
  const total = rows.filter(d => d.status === 'Succeeded').reduce((s, d) => s + d.amount, 0);
  lines.push('', csvRow('', '', '', '', 'Total (succeeded only)', fixed(total)));
  csvFile(res, lines.join('\n') + '\n', `funding-report-${stamp()}.csv`);
}));

reportsRouter.get('/program-registrations.csv', h(async (req, res) => {
  const termId = toInt(req.query.termId);
  const batches = await query(
    `SELECT b.*, t.name AS termName, hh.householdName, m.firstName AS mFirst, m.lastName AS mLast, m.email AS mEmail
       FROM program_registration_batches b
       LEFT JOIN program_terms t ON t.id = b.programTermId
       LEFT JOIN households hh ON hh.id = b.householdId
       LEFT JOIN members m ON m.id = b.registeredByMemberId
       ${termId !== null ? 'WHERE b.programTermId = ?' : ''} ORDER BY b.createdAtUtc ASC, b.id ASC`, termId !== null ? [termId] : []);
  const kids = batches.length
    ? await query('SELECT * FROM program_registration_children WHERE batchId IN (?) ORDER BY childPositionInFamily, id', [batches.map(b => b.id)]) : [];

  const lines = [csvRow('Registration Date', 'Program Term', 'Household', 'Registered By', 'Parent Email', 'Child Name', 'Date of Birth',
    'Level', 'Position in Family', 'Base Fee', 'Discount %', 'Fee Charged', 'Batch Status', 'Paid Date')];
  for (const b of batches)
    for (const c of kids.filter(k => k.batchId === b.id))
      lines.push(csvRow(fmtDateTimeMinute(b.createdAtUtc), b.termName ?? '', b.householdName ?? '',
        b.mFirst != null ? `${b.mFirst} ${b.mLast}` : '', b.mEmail ?? '', `${c.firstName} ${c.lastName}`, c.dateOfBirth,
        c.programGroup, c.childPositionInFamily, fixed(c.baseFee), pct(c.discountPercentApplied), fixed(c.feeCharged),
        b.status, b.paidAtUtc ? String(b.paidAtUtc).slice(0, 10) : ''));
  const paid = batches.filter(b => b.status === 'Paid');
  const totalCollected = paid.reduce((s, b) => s + b.totalAmount, 0);
  const totalChildren = paid.reduce((s, b) => s + kids.filter(k => k.batchId === b.id).length, 0);
  lines.push('', csvRow('', '', '', '', '', '', '', '', '', '', 'Children (paid)', totalChildren, 'Total collected', fixed(totalCollected)));
  csvFile(res, lines.join('\n') + '\n', `program-registrations-report-${stamp()}.csv`);
}));
