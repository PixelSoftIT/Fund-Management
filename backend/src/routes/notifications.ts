import { Router } from 'express';
import { exec, insert, query, queryOne, scalar } from '../db';
import { authorize } from '../auth';
import { audit } from '../services/audit';
import { sendNotification } from '../services/notifications';
import { ENUMS, h, intParams, matchEnum, toInt } from '../util';

export const notificationsRouter = Router();
intParams(notificationsRouter, 'id', 'groupId', 'recipientId');
notificationsRouter.use(authorize('Admin', 'Secretary'));

notificationsRouter.get('/groups', h(async (_req, res) => {
  res.json(await query(
    `SELECT g.id, g.name, g.description,
            (SELECT COUNT(*) FROM notification_group_recipients r WHERE r.notificationGroupId = g.id) AS recipientCount
       FROM notification_groups g ORDER BY g.id`));
}));

notificationsRouter.post('/groups', h(async (req, res) => {
  const b = req.body ?? {};
  const id = await insert('notification_groups', { name: b.name ?? '', description: b.description ?? null, createdAtUtc: new Date() });
  res.json({ id, name: b.name ?? '', description: b.description ?? null, recipientCount: 0 });
}));

notificationsRouter.post('/groups/:groupId/recipients', h(async (req, res) => {
  if (!(await scalar('SELECT id FROM notification_groups WHERE id = ?', [req.params.groupId]))) { res.status(404).end(); return; }
  const b = req.body ?? {};
  await insert('notification_group_recipients', {
    notificationGroupId: Number(req.params.groupId), memberId: toInt(b.memberId), contactId: toInt(b.contactId),
    email: b.email ?? null, phone: b.phone ?? null, displayName: b.displayName ?? '',
  });
  res.status(204).end();
}));

notificationsRouter.delete('/groups/:groupId/recipients/:recipientId', h(async (req, res) => {
  const n = await exec('DELETE FROM notification_group_recipients WHERE id = ? AND notificationGroupId = ?', [req.params.recipientId, req.params.groupId]);
  if (!n) { res.status(404).end(); return; }
  res.status(204).end();
}));

notificationsRouter.get('/groups/:groupId/recipients', h(async (req, res) => {
  res.json(await query(
    `SELECT r.id,
            CASE WHEN r.displayName <> '' THEN r.displayName
                 WHEN m.id IS NOT NULL THEN CONCAT(m.firstName, ' ', m.lastName)
                 WHEN c.id IS NOT NULL THEN CONCAT(c.firstName, ' ', c.lastName)
                 ELSE 'Recipient' END AS name,
            COALESCE(r.email, m.email, c.email) AS email,
            COALESCE(r.phone, m.phone, c.phone) AS phone
       FROM notification_group_recipients r
       LEFT JOIN members m ON m.id = r.memberId
       LEFT JOIN contacts c ON c.id = r.contactId
      WHERE r.notificationGroupId = ? ORDER BY r.id`, [req.params.groupId]));
}));

notificationsRouter.post('/send', h(async (req, res) => {
  const b = req.body ?? {};
  const category = matchEnum(b.category, ENUMS.NotificationCategory);
  if (!category) { res.status(400).send('Invalid category.'); return; }
  const channel = matchEnum(b.channel, ENUMS.NotificationChannel);
  if (!channel) { res.status(400).send('Invalid channel. Use Email, Sms, or Both.'); return; }
  const n = await sendNotification({
    category, channel, subject: b.subject ?? '', body: b.body ?? '', groupId: toInt(b.groupId),
    memberIds: Array.isArray(b.memberIds) ? b.memberIds : null, contactIds: Array.isArray(b.contactIds) ? b.contactIds : null,
    adHocRecipients: Array.isArray(b.adHocRecipients) ? b.adHocRecipients : null, sentByUserId: req.user!.id,
  });
  await audit(req, 'Notification.Send', 'Notification', n.id, `Category=${category}, Channel=${channel}, Recipients=${n.recipientCount}`);
  res.json({ ...n, deliveries: null });
}));

notificationsRouter.get('/history', h(async (_req, res) => {
  const rows = await query(
    `SELECT id, category, channel, subject, status, sentAtUtc, recipientCount, failureCount
       FROM notifications ORDER BY createdAtUtc DESC, id DESC LIMIT 100`);
  res.json(rows.map(r => ({ ...r, deliveries: null })));
}));

notificationsRouter.get('/:id/deliveries', h(async (req, res) => {
  res.json(await query(
    'SELECT recipientName, email, phone, status, errorMessage FROM notification_deliveries WHERE notificationId = ? ORDER BY id', [req.params.id]));
}));
