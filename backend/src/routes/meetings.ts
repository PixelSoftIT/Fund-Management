import { Router } from 'express';
import { exec, insert, query, queryOne, scalar, update, withTx } from '../db';
import { authorize } from '../auth';
import { ENUMS, h, intParams, matchEnum, parseDateTime, toInt } from '../util';

export const meetingsRouter = Router();
intParams(meetingsRouter, 'id');
meetingsRouter.use(authorize());

async function meetingDtos(where: string, params: any[]) {
  const meetings = await query(`SELECT * FROM meetings ${where} ORDER BY scheduledAtUtc DESC, id DESC`, params);
  if (!meetings.length) return [];
  const att = await query('SELECT * FROM meeting_attendees WHERE meetingId IN (?) ORDER BY id', [meetings.map(m => m.id)]);
  return meetings.map(m => ({
    id: m.id, title: m.title, type: m.type, status: m.status, scheduledAtUtc: m.scheduledAtUtc, location: m.location,
    agendaText: m.agendaText, minutesText: m.minutesText, minutesRecordedAtUtc: m.minutesRecordedAtUtc,
    attendees: att.filter(a => a.meetingId === m.id).map(a => ({ memberId: a.memberId, name: a.name, attended: a.attended })),
  }));
}

meetingsRouter.get('/', h(async (req, res) => {
  const status = matchEnum(req.query.status, ENUMS.MeetingStatus);
  res.json(await meetingDtos(status ? 'WHERE status = ?' : '', status ? [status] : []));
}));

meetingsRouter.get('/:id', h(async (req, res) => {
  const [m] = await meetingDtos('WHERE id = ?', [req.params.id]);
  if (!m) { res.status(404).end(); return; }
  res.json(m);
}));

meetingsRouter.post('/', authorize('Admin', 'Secretary'), h(async (req, res) => {
  const b = req.body ?? {};
  const type = matchEnum(b.type, ENUMS.MeetingType);
  if (!type) { res.status(400).send('Invalid meeting type. Use Board, Committee, General, Volunteer, or Other.'); return; }
  const id = await insert('meetings', {
    title: b.title ?? '', type, status: 'Scheduled', scheduledAtUtc: parseDateTime(b.scheduledAtUtc) ?? new Date(),
    location: b.location ?? '', agendaText: b.agendaText ?? null, createdAtUtc: new Date(),
  });
  res.json((await meetingDtos('WHERE id = ?', [id]))[0]);
}));

meetingsRouter.post('/:id/minutes', authorize('Admin', 'Secretary'), h(async (req, res) => {
  const id = Number(req.params.id);
  if (!(await scalar('SELECT id FROM meetings WHERE id = ?', [id]))) { res.status(404).end(); return; }
  const b = req.body ?? {};
  const attendees: any[] = Array.isArray(b.attendees) ? b.attendees : [];
  await withTx(async conn => {
    await update('meetings', id, {
      minutesText: b.minutesText ?? '', minutesRecordedByUserId: req.user!.id, minutesRecordedAtUtc: new Date(), status: 'Completed',
    }, conn);
    await exec('DELETE FROM meeting_attendees WHERE meetingId = ?', [id], conn);
    for (const a of attendees)
      await insert('meeting_attendees', { meetingId: id, memberId: toInt(a.memberId), name: a.name ?? '', attended: !!a.attended }, conn);
  });
  res.status(204).end();
}));

meetingsRouter.post('/:id/cancel', authorize('Admin', 'Secretary'), h(async (req, res) => {
  if (!(await scalar('SELECT id FROM meetings WHERE id = ?', [req.params.id]))) { res.status(404).end(); return; }
  await update('meetings', req.params.id, { status: 'Cancelled' });
  res.status(204).end();
}));
