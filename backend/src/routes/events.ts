import { Router } from 'express';
import { exec, insert, query, queryOne, scalar, update, withTx } from '../db';
import { authorize, optionalAuth } from '../auth';
import { h, intParams, parseDateTime, toInt } from '../util';

export const eventsRouter = Router();
intParams(eventsRouter, 'id');

async function eventDtos(where: string, params: any[], order: string) {
  const events = await query(`SELECT * FROM events ${where} ORDER BY ${order}`, params);
  if (!events.length) return [];
  const ids = events.map(e => e.id);
  const counts = await query<{ eventId: number; n: number }>(
    `SELECT eventId, COUNT(*) AS n FROM event_registrations WHERE eventId IN (?) AND status <> 'CancelledRefunded' GROUP BY eventId`, [ids]);
  const links = await query<{ eventId: number; id: number; name: string }>(
    `SELECT ep.eventId, p.id, p.name FROM event_projects ep JOIN projects p ON p.id = ep.projectId WHERE ep.eventId IN (?) ORDER BY p.id`, [ids]);
  return events.map(e => ({
    id: e.id, title: e.title, description: e.description, startUtc: e.startUtc, endUtc: e.endUtc, location: e.location,
    ticketPrice: e.ticketPrice, capacity: e.capacity,
    registeredCount: counts.find(c => c.eventId === e.id)?.n ?? 0,
    openToPublic: e.openToPublic,
    linkedProjects: links.filter(l => l.eventId === e.id).map(l => ({ id: l.id, name: l.name })),
  }));
}

eventsRouter.get('/', h(async (_req, res) => {
  res.json(await eventDtos('WHERE isActive = 1 AND startUtc >= ?', [new Date()], 'startUtc ASC'));
}));

eventsRouter.get('/all', authorize('Admin', 'Secretary'), h(async (_req, res) => {
  res.json(await eventDtos('', [], 'startUtc DESC'));
}));

function eventData(b: any) {
  return {
    title: b.title ?? '', description: b.description ?? '', startUtc: parseDateTime(b.startUtc) ?? new Date(),
    endUtc: parseDateTime(b.endUtc), location: b.location ?? '', ticketPrice: b.ticketPrice ?? null,
    capacity: toInt(b.capacity), openToPublic: b.openToPublic !== false, linkedFundId: toInt(b.linkedFundId),
  };
}
const projectIdList = (b: any): number[] =>
  Array.isArray(b.projectIds) ? [...new Set<number>(b.projectIds.map(toInt).filter((n: number | null): n is number => n !== null))] : [];

eventsRouter.post('/', authorize('Admin'), h(async (req, res) => {
  const b = req.body ?? {};
  const id = await withTx(async conn => {
    const eid = await insert('events', { ...eventData(b), isActive: true }, conn);
    for (const pid of projectIdList(b)) await insert('event_projects', { eventId: eid, projectId: pid }, conn);
    return eid;
  });
  res.status(201).location('/api/events').json({ id });
}));

eventsRouter.put('/:id', authorize('Admin'), h(async (req, res) => {
  const id = Number(req.params.id);
  if (!(await scalar('SELECT id FROM events WHERE id = ?', [id]))) { res.status(404).end(); return; }
  const b = req.body ?? {};
  await withTx(async conn => {
    await update('events', id, eventData(b), conn);
    await exec('DELETE FROM event_projects WHERE eventId = ?', [id], conn);
    for (const pid of projectIdList(b)) await insert('event_projects', { eventId: id, projectId: pid }, conn);
  });
  res.status(204).end();
}));

eventsRouter.post('/:id/deactivate', authorize('Admin'), h(async (req, res) => {
  if (!(await scalar('SELECT id FROM events WHERE id = ?', [req.params.id]))) { res.status(404).end(); return; }
  await update('events', req.params.id, { isActive: false });
  res.status(204).end();
}));

eventsRouter.post('/register', optionalAuth, h(async (req, res) => {
  const b = req.body ?? {};
  const ev: any = await queryOne('SELECT * FROM events WHERE id = ?', [toInt(b.eventId)]);
  if (!ev || !ev.isActive) { res.status(404).send('Event not found.'); return; }
  if (!ev.openToPublic && !req.user) { res.status(403).send('This event is for members only — please log in.'); return; }
  const guests = toInt(b.guestCount) ?? 1;
  if (ev.capacity !== null) {
    const current = (await scalar<number>(`SELECT COALESCE(SUM(guestCount),0) FROM event_registrations WHERE eventId = ? AND status <> 'CancelledRefunded'`, [ev.id])) ?? 0;
    if (current + guests > ev.capacity) { res.status(400).send('Not enough spots remaining for this event.'); return; }
  }
  const id = await insert('event_registrations', {
    eventId: ev.id, attendeeName: b.attendeeName ?? '', attendeeEmail: b.attendeeEmail ?? '', attendeePhone: b.attendeePhone ?? null,
    guestCount: guests, status: 'Registered', registeredAtUtc: new Date(),
  });
  res.json({ id, requiresPayment: ev.ticketPrice !== null && ev.ticketPrice > 0 });
}));

eventsRouter.get('/:id/registrations', authorize('Admin'), h(async (req, res) => {
  res.json(await query(
    'SELECT id, attendeeName, attendeeEmail, guestCount, status FROM event_registrations WHERE eventId = ? ORDER BY id', [req.params.id]));
}));
