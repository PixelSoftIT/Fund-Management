import { Router } from 'express';
import { insert, query, queryOne, scalar, update } from '../db';
import { authorize } from '../auth';
import { blankToNull, intParams, h, parseDateTime, toInt } from '../util';

export const fundsRouter = Router();
intParams(fundsRouter, 'id');

export const FUND_RAISED_SQL = `SELECT COALESCE(SUM(d.amount),0) FROM donations d WHERE d.fundId = f.id AND d.status = 'Succeeded'`;

// Shared SELECT that yields the FundDto shape (id, name, ..., raisedAmount, ..., projectName).
export const fundSelect = () =>
  `SELECT f.id, f.name, f.description, f.category, f.goalAmount, (${FUND_RAISED_SQL}) AS raisedAmount,
          f.isActive, f.allowNonMemberDonations, f.endDateUtc, f.projectId, p.name AS projectName
     FROM funds f LEFT JOIN projects p ON p.id = f.projectId`;

fundsRouter.get('/', h(async (_req, res) => {
  res.json(await query(`${fundSelect()} WHERE f.isActive = 1`));
}));

fundsRouter.get('/:id', h(async (req, res) => {
  const f = await queryOne(`${fundSelect()} WHERE f.id = ?`, [req.params.id]);
  if (!f) { res.status(404).end(); return; }
  res.json(f);
}));

function fundData(b: any) {
  return {
    name: b.name ?? '', description: b.description ?? '', category: b.category ?? 'General',
    goalAmount: b.goalAmount ?? null, allowNonMemberDonations: b.allowNonMemberDonations !== false,
    endDateUtc: parseDateTime(b.endDateUtc), projectId: toInt(b.projectId),
  };
}

fundsRouter.post('/', authorize('Admin'), h(async (req, res) => {
  const d = fundData(req.body ?? {});
  if (d.projectId && !(await scalar('SELECT id FROM projects WHERE id = ?', [d.projectId]))) {
    res.status(400).send('The selected project does not exist.'); return;
  }
  const id = await insert('funds', { ...d, isActive: true, createdAtUtc: new Date() });
  res.status(201).location(`/api/funds/${id}`).json(await queryOne(`${fundSelect()} WHERE f.id = ?`, [id]));
}));

fundsRouter.put('/:id', authorize('Admin'), h(async (req, res) => {
  if (!(await scalar('SELECT id FROM funds WHERE id = ?', [req.params.id]))) { res.status(404).end(); return; }
  const d = fundData(req.body ?? {});
  if (d.projectId && !(await scalar('SELECT id FROM projects WHERE id = ?', [d.projectId]))) {
    res.status(400).send('The selected project does not exist.'); return;
  }
  await update('funds', req.params.id, d);
  res.status(204).end();
}));

fundsRouter.post('/:id/deactivate', authorize('Admin'), h(async (req, res) => {
  if (!(await scalar('SELECT id FROM funds WHERE id = ?', [req.params.id]))) { res.status(404).end(); return; }
  await update('funds', req.params.id, { isActive: false });
  res.status(204).end();
}));
