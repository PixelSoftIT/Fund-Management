import { Router } from 'express';
import { insert, query, queryOne, scalar, update } from '../db';
import { authorize } from '../auth';
import { audit } from '../services/audit';
import { dateOnly, ENUMS, h, intParams, matchEnum, parseDateOnly, toInt } from '../util';

export const financeRouter = Router();
intParams(financeRouter, 'id', 'projectId');
financeRouter.use(authorize('Admin', 'Treasurer'));

function filters(req: any, alias: string) {
  const where: string[] = []; const p: any[] = [];
  const projectId = toInt(req.query.projectId), fundId = toInt(req.query.fundId);
  if (projectId !== null) { where.push(`${alias}.projectId = ?`); p.push(projectId); }
  if (fundId !== null) { where.push(`${alias}.fundId = ?`); p.push(fundId); }
  return { clause: where.length ? 'WHERE ' + where.join(' AND ') : '', p };
}

const EXPENSE_SELECT = `SELECT e.id, e.description, e.category, e.amount, e.vendor, e.expenseDate, e.status,
       e.projectId, p.name AS projectName, e.fundId, f.name AS fundName, e.receiptUrl
  FROM expenses e LEFT JOIN projects p ON p.id = e.projectId LEFT JOIN funds f ON f.id = e.fundId`;

financeRouter.get('/expenses', h(async (req, res) => {
  const { clause, p } = filters(req, 'e');
  res.json(await query(`${EXPENSE_SELECT} ${clause} ORDER BY e.expenseDate DESC, e.id DESC`, p));
}));

financeRouter.post('/expenses', h(async (req, res) => {
  const b = req.body ?? {};
  const id = await insert('expenses', {
    description: b.description ?? '', category: b.category ?? 'General', amount: Number(b.amount) || 0, vendor: b.vendor ?? null,
    expenseDate: parseDateOnly(b.expenseDate) ?? dateOnly(), projectId: toInt(b.projectId), fundId: toInt(b.fundId),
    receiptUrl: b.receiptUrl ?? null, submittedByUserId: req.user!.id, status: 'Pending', createdAtUtc: new Date(),
  });
  const e: any = await queryOne('SELECT * FROM expenses WHERE id = ?', [id]);
  res.json({
    id, description: e.description, category: e.category, amount: e.amount, vendor: e.vendor, expenseDate: e.expenseDate,
    status: e.status, projectId: e.projectId, projectName: null, fundId: e.fundId, fundName: null, receiptUrl: e.receiptUrl,
  });
}));

async function expenseOr404(req: any, res: any) {
  const e: any = await queryOne('SELECT * FROM expenses WHERE id = ?', [req.params.id]);
  if (!e) res.status(404).end();
  return e;
}

financeRouter.post('/expenses/:id/approve', h(async (req, res) => {
  const e = await expenseOr404(req, res); if (!e) return;
  await update('expenses', e.id, { status: 'Approved', approvedByUserId: req.user!.id, approvedAtUtc: new Date() });
  await audit(req, 'Expense.Approve', 'Expense', e.id, `Amount=${e.amount}`);
  res.status(204).end();
}));
financeRouter.post('/expenses/:id/mark-paid', h(async (req, res) => {
  const e = await expenseOr404(req, res); if (!e) return;
  await update('expenses', e.id, { status: 'Paid' });
  res.status(204).end();
}));
financeRouter.post('/expenses/:id/reject', h(async (req, res) => {
  const e = await expenseOr404(req, res); if (!e) return;
  await update('expenses', e.id, { status: 'Rejected' });
  res.status(204).end();
}));

const INCOME_SELECT = `SELECT i.id, i.source, i.description, i.amount, i.incomeDate, i.method,
       i.projectId, p.name AS projectName, i.fundId, f.name AS fundName
  FROM income_entries i LEFT JOIN projects p ON p.id = i.projectId LEFT JOIN funds f ON f.id = i.fundId`;

financeRouter.get('/income', h(async (req, res) => {
  const { clause, p } = filters(req, 'i');
  res.json(await query(`${INCOME_SELECT} ${clause} ORDER BY i.incomeDate DESC, i.id DESC`, p));
}));

financeRouter.post('/income', h(async (req, res) => {
  const b = req.body ?? {};
  const method = matchEnum(b.method, ENUMS.IncomeMethod);
  if (!method) { res.status(400).send('Invalid method. Use Cash, Check, BankTransfer, Stripe, Grant, or Other.'); return; }
  const id = await insert('income_entries', {
    source: b.source ?? '', description: b.description ?? null, amount: Number(b.amount) || 0,
    incomeDate: parseDateOnly(b.incomeDate) ?? dateOnly(), method, projectId: toInt(b.projectId), fundId: toInt(b.fundId),
    recordedByUserId: req.user!.id, createdAtUtc: new Date(),
  });
  const i: any = await queryOne('SELECT * FROM income_entries WHERE id = ?', [id]);
  res.json({
    id, source: i.source, description: i.description, amount: i.amount, incomeDate: i.incomeDate, method: i.method,
    projectId: i.projectId, projectName: null, fundId: i.fundId, fundName: null,
  });
}));

financeRouter.get('/projects/:projectId/summary', h(async (req, res) => {
  const project: any = await queryOne('SELECT * FROM projects WHERE id = ?', [req.params.projectId]);
  if (!project) { res.status(404).end(); return; }
  const totalDonations = (await scalar<number>(
    `SELECT COALESCE(SUM(d.amount),0) FROM donations d JOIN funds f ON f.id = d.fundId WHERE f.projectId = ? AND d.status = 'Succeeded'`, [project.id])) ?? 0;
  const totalManualIncome = (await scalar<number>('SELECT COALESCE(SUM(amount),0) FROM income_entries WHERE projectId = ?', [project.id])) ?? 0;
  const totalExpenses = (await scalar<number>(`SELECT COALESCE(SUM(amount),0) FROM expenses WHERE projectId = ? AND status <> 'Rejected'`, [project.id])) ?? 0;
  const totalIncome = totalDonations + totalManualIncome;
  res.json({
    projectId: project.id, projectName: project.name, totalDonations, totalManualIncome, totalIncome, totalExpenses,
    netBalance: totalIncome - totalExpenses, budget: project.budget,
  });
}));
