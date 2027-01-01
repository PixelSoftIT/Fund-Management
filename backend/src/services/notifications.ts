import { insert, query, update } from '../db';
import { emailSender } from './email';
import { smsSender } from './sms';
import { isBlank } from '../util';

export interface RecipientInput { name: string; email?: string | null; phone?: string | null }

export interface SendNotificationArgs {
  category: string; channel: string; subject: string; body: string;
  groupId?: number | null; memberIds?: number[] | null; contactIds?: number[] | null;
  adHocRecipients?: RecipientInput[] | null; sentByUserId: string;
}

// Collects recipients from a group, members, contacts and ad-hoc entries, de-duplicates them,
// sends by email and/or SMS, and records a delivery row for each person.
export async function sendNotification(a: SendNotificationArgs) {
  let recipients: RecipientInput[] = [];

  if (a.groupId) {
    const rows = await query(
      `SELECT r.displayName, r.email, r.phone,
              m.firstName AS mFirst, m.lastName AS mLast, m.email AS mEmail, m.phone AS mPhone,
              c.firstName AS cFirst, c.lastName AS cLast, c.email AS cEmail, c.phone AS cPhone
         FROM notification_group_recipients r
         LEFT JOIN members m ON m.id = r.memberId
         LEFT JOIN contacts c ON c.id = r.contactId
        WHERE r.notificationGroupId = ?`, [a.groupId]);
    for (const r of rows) {
      let name: string = r.displayName;
      const email = r.email ?? r.mEmail ?? r.cEmail ?? null;
      const phone = r.phone ?? r.mPhone ?? r.cPhone ?? null;
      if (isBlank(name)) name = r.mFirst != null ? `${r.mFirst} ${r.mLast}` : r.cFirst != null ? `${r.cFirst} ${r.cLast}` : 'Recipient';
      recipients.push({ name, email, phone });
    }
  }
  if (a.memberIds?.length) {
    const rows = await query('SELECT firstName, lastName, email, phone FROM members WHERE id IN (?)', [a.memberIds]);
    recipients.push(...rows.map(m => ({ name: `${m.firstName} ${m.lastName}`, email: m.email, phone: m.phone })));
  }
  if (a.contactIds?.length) {
    const rows = await query('SELECT firstName, lastName, email, phone FROM contacts WHERE id IN (?)', [a.contactIds]);
    recipients.push(...rows.map(c => ({ name: `${c.firstName} ${c.lastName}`, email: c.email, phone: c.phone })));
  }
  if (a.adHocRecipients?.length) recipients.push(...a.adHocRecipients);

  // De-duplicate on (email lower-case, phone), keeping the first.
  const seen = new Set<string>();
  recipients = recipients.filter(r => {
    const key = `${(r.email ?? '').toLowerCase()}|${r.phone ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const now = new Date();
  const notificationId = await insert('notifications', {
    category: a.category, channel: a.channel, subject: a.subject, body: a.body,
    status: 'Sending', notificationGroupId: a.groupId ?? null, sentByUserId: a.sentByUserId,
    createdAtUtc: now, recipientCount: recipients.length, failureCount: 0,
  });

  let failureCount = 0;
  const wantsEmail = a.channel === 'Email' || a.channel === 'Both';
  const wantsSms = a.channel === 'Sms' || a.channel === 'Both';

  for (const r of recipients) {
    let attempted = false, succeeded = false;
    if (wantsEmail && !isBlank(r.email)) {
      attempted = true;
      succeeded = (await emailSender.send(r.email!, r.name, a.subject, a.body)) || succeeded;
    }
    if (wantsSms && !isBlank(r.phone)) {
      attempted = true;
      succeeded = (await smsSender.send(r.phone!, `${a.subject}\n${a.body}`)) || succeeded;
    }
    let status = 'Sent', error: string | null = null, deliveredAt: Date | null = null;
    if (!attempted) { status = 'Failed'; error = 'No email/phone on file for the requested channel.'; failureCount++; }
    else if (succeeded) { deliveredAt = new Date(); }
    else { status = 'Failed'; error = 'Delivery failed — check email/SMS provider configuration.'; failureCount++; }
    await insert('notification_deliveries', {
      notificationId, recipientName: r.name, email: r.email ?? null, phone: r.phone ?? null,
      channel: a.channel, status, errorMessage: error, deliveredAtUtc: deliveredAt,
    });
  }

  const sentAt = new Date();
  await update('notifications', notificationId, { status: 'Sent', sentAtUtc: sentAt, failureCount });
  return {
    id: notificationId, category: a.category, channel: a.channel, subject: a.subject, status: 'Sent',
    sentAtUtc: sentAt.toISOString(), recipientCount: recipients.length, failureCount,
  };
}
