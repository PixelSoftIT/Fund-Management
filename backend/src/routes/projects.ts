import { Router } from 'express';
import { insert, query, queryOne, scalar, update } from '../db';
import { authorize } from '../auth';
import { dateOnly, ENUMS, intParams, h, matchEnum, parseDateOnly } from '../util';
import { fundSelect } from './funds';

export const projectsRouter = Router();
intParams(projectsRouter, 'id');

async function projectDtos(where: string, params: any[]) {
  const projects = await query(`SELECT * FROM projects ${where} ORDER BY id`, params);
  if (!projects.length) return [];
  const funds = await query(`${fundSelect()} WHERE f.projectId IN (?) ORDER BY f.id`, [projects.map(p => p.id)]);
  return projects.map(p => {
    const pf = funds.filter(f => f.projectId === p.id);
    return {
      id: p.id, name: p.name, description: p.description, status: p.status, budget: p.budget,
      raisedAmount: pf.reduce((s, f) => s + f.raisedAmount, 0),
      startDate: p.startDate, targetCompletionDate: p.targetCompletionDate, completedDate: p.completedDate,
      managerName: p.managerName, managerContact: p.managerContact, isActive: p.isActive,
      fundCount: pf.length, funds: pf,
    };
  });
}

projectsRouter.get('/', h(async (req, res) => {
  const activeOnly = String(req.query.activeOnly ?? 'true').toLowerCase() !== 'false';
  res.json(await projectDtos(activeOnly ? 'WHERE isActive = 1' : '', []));
}));

projectsRouter.get('/:id', h(async (req, res) => {
  const [p] = await projectDtos('WHERE id = ?', [req.params.id]);
  if (!p) { res.status(404).end(); return; }
  res.json(p);
}));

const STATUS_ERR = 'Invalid status. Use Planned, InProgress, OnHold, Completed, or Cancelled.';

function projectData(b: any, status: string) {
  return {
    name: b.name ?? '', description: b.description ?? '', status, budget: b.budget ?? null,
    startDate: parseDateOnly(b.startDate), targetCompletionDate: parseDateOnly(b.targetCompletionDate),
    managerName: b.managerName ?? null, managerContact: b.managerContact ?? null,
  };
}

projectsRouter.post('/', authorize('Admin'), h(async (req, res) => {
  const status = matchEnum(req.body?.status, ENUMS.ProjectStatus);
  if (!status) { res.status(400).send(STATUS_ERR); return; }
  const id = await insert('projects', { ...projectData(req.body, status), isActive: true, createdAtUtc: new Date() });
  const [dto] = await projectDtos('WHERE id = ?', [id]);
  res.status(201).location(`/api/projects/${id}`).json(dto);
}));

projectsRouter.put('/:id', authorize('Admin'), h(async (req, res) => {
  if (!(await scalar('SELECT id FROM projects WHERE id = ?', [req.params.id]))) { res.status(404).end(); return; }
  const status = matchEnum(req.body?.status, ENUMS.ProjectStatus);
  if (!status) { res.status(400).send(STATUS_ERR); return; }
  await update('projects', req.params.id, projectData(req.body, status));
  res.status(204).end();
}));

projectsRouter.patch('/:id/status', authorize('Admin'), h(async (req, res) => {
  if (!(await scalar('SELECT id FROM projects WHERE id = ?', [req.params.id]))) { res.status(404).end(); return; }
  const status = matchEnum(req.body?.status, ENUMS.ProjectStatus);
  if (!status) { res.status(400).send('Invalid status.'); return; }
  const data: any = { status };
  if (status === 'Completed') data.completedDate = parseDateOnly(req.body?.completedDate) ?? dateOnly();
  await update('projects', req.params.id, data);
  res.status(204).end();
}));

projectsRouter.post('/:id/archive', authorize('Admin'), h(async (req, res) => {
  if (!(await scalar('SELECT id FROM projects WHERE id = ?', [req.params.id]))) { res.status(404).end(); return; }
  await update('projects', req.params.id, { isActive: false });
  res.status(204).end();
}));
