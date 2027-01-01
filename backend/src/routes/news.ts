import { Router } from 'express';
import { exec, insert, query, queryOne, update } from '../db';
import { authorize } from '../auth';
import { h, intParams } from '../util';

// Public news and notices for the temple home site, edited by the Admin or Secretary.
export const newsRouter = Router();
intParams(newsRouter, 'id');

const CATEGORIES = ['News', 'Notice'];
const SELECT = `SELECT id, category, title, body, imageUrl, DATE_FORMAT(publishedOn, '%Y-%m-%d') AS publishedOn, isPublished FROM news_posts`;
const ORDER = 'ORDER BY (publishedOn IS NULL), publishedOn DESC, id DESC';

const dto = (r: any) => ({
  id: r.id, category: r.category, title: r.title, body: r.body, imageUrl: r.imageUrl ?? null,
  publishedOn: r.publishedOn ?? null, isPublished: !!r.isPublished,
});

function data(b: any): { value?: any; error?: string } {
  const title = String(b.title ?? '').trim();
  if (!title) return { error: 'A title is required.' };
  const category = CATEGORIES.find(c => c.toLowerCase() === String(b.category ?? 'News').toLowerCase());
  if (!category) return { error: 'Category must be News or Notice.' };
  const date = b.publishedOn ? String(b.publishedOn).slice(0, 10) : null;
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: 'Date must look like 2026-12-31.' };
  const imageUrl = String(b.imageUrl ?? '').trim();
  if (imageUrl && !/^(https?:\/\/|\/)/.test(imageUrl)) return { error: 'Image must be a web address starting with https://' };
  return { value: { category, title, body: String(b.body ?? ''), imageUrl: imageUrl || null, publishedOn: date, isPublished: b.isPublished !== false } };
}

// PUBLIC: published posts only
newsRouter.get('/', h(async (req, res) => {
  const cat = CATEGORIES.find(c => c.toLowerCase() === String(req.query.category ?? '').toLowerCase());
  const limit = Math.min(Math.max(parseInt(String(req.query.limit ?? '50'), 10) || 50, 1), 200);
  const rows = await query(`${SELECT} WHERE isPublished = 1 ${cat ? 'AND category = ?' : ''} ${ORDER} LIMIT ${limit}`, cat ? [cat] : []);
  res.json(rows.map(dto));
}));

newsRouter.get('/all', authorize('Admin', 'Secretary'), h(async (_req, res) => {
  res.json((await query(`${SELECT} ${ORDER}`)).map(dto));
}));

newsRouter.post('/', authorize('Admin', 'Secretary'), h(async (req, res) => {
  const d = data(req.body ?? {});
  if (d.error) { res.status(400).send(d.error); return; }
  const id = await insert('news_posts', { ...d.value, createdAtUtc: new Date() });
  res.status(201).json(dto(await queryOne(`${SELECT} WHERE id = ?`, [id])));
}));

newsRouter.put('/:id', authorize('Admin', 'Secretary'), h(async (req, res) => {
  const id = Number(req.params.id);
  if (!(await queryOne('SELECT id FROM news_posts WHERE id = ?', [id]))) { res.status(404).end(); return; }
  const d = data(req.body ?? {});
  if (d.error) { res.status(400).send(d.error); return; }
  await update('news_posts', id, d.value);
  res.json(dto(await queryOne(`${SELECT} WHERE id = ?`, [id])));
}));

newsRouter.delete('/:id', authorize('Admin', 'Secretary'), h(async (req, res) => {
  const n = await exec('DELETE FROM news_posts WHERE id = ?', [Number(req.params.id)]);
  if (!n) { res.status(404).end(); return; }
  res.status(204).end();
}));
