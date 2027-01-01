import { Router } from 'express';
import { exec, insert, query, queryOne, scalar, update } from '../db';
import { authorize } from '../auth';
import { h, intParams } from '../util';

export const contactsRouter = Router();
intParams(contactsRouter, 'id');
contactsRouter.use(authorize('Admin', 'Treasurer', 'Secretary'));

const COLS = 'id, firstName, lastName, email, phone, notes, createdAtUtc';

contactsRouter.get('/', h(async (req, res) => {
  const search = String(req.query.search ?? '').trim().toLowerCase();
  const like = `%${search}%`;
  res.json(await query(
    `SELECT ${COLS} FROM contacts ${search ? 'WHERE LOWER(firstName) LIKE ? OR LOWER(lastName) LIKE ? OR LOWER(email) LIKE ?' : ''} ORDER BY lastName, id`,
    search ? [like, like, like] : []));
}));

const data = (b: any) => ({ firstName: b.firstName ?? '', lastName: b.lastName ?? '', email: b.email ?? null, phone: b.phone ?? null, notes: b.notes ?? null });

contactsRouter.post('/', h(async (req, res) => {
  const id = await insert('contacts', { ...data(req.body ?? {}), createdAtUtc: new Date() });
  res.json(await queryOne(`SELECT ${COLS} FROM contacts WHERE id = ?`, [id]));
}));

contactsRouter.put('/:id', h(async (req, res) => {
  if (!(await scalar('SELECT id FROM contacts WHERE id = ?', [req.params.id]))) { res.status(404).end(); return; }
  await update('contacts', req.params.id, data(req.body ?? {}));
  res.status(204).end();
}));

contactsRouter.delete('/:id', h(async (req, res) => {
  if (!(await scalar('SELECT id FROM contacts WHERE id = ?', [req.params.id]))) { res.status(404).end(); return; }
  // The old database cleared these links automatically; do it here since there are no foreign keys.
  await exec('UPDATE notification_group_recipients SET contactId = NULL WHERE contactId = ?', [req.params.id]);
  await exec('UPDATE invoices SET contactId = NULL WHERE contactId = ?', [req.params.id]);
  await exec('UPDATE program_enrolments SET contactId = NULL WHERE contactId = ?', [req.params.id]);
  await exec('DELETE FROM contacts WHERE id = ?', [req.params.id]);
  res.status(204).end();
}));
