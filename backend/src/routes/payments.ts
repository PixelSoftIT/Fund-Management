import { Router } from 'express';
import { insert, query, queryOne, scalar, update } from '../db';
import { authorize, optionalAuth } from '../auth';
import { config } from '../config';
import { emailSender } from '../services/email';
import { smsSender } from '../services/sms';
import { stripeService } from '../services/stripe';
import { pdfService } from '../services/pdf';
import { syncFeeIncome } from './enrolments';
import { getOrgSettings } from './settings';
import { h, htmlEscape, intParams, isBlank, toInt } from '../util';

export const paymentsRouter = Router();
intParams(paymentsRouter, 'donationId');

paymentsRouter.post('/create-intent', optionalAuth, h(async (req, res) => {
  const b = req.body ?? {};
  const amount = Number(b.amount);
  if (!(amount > 0)) { res.status(400).send('Amount must be greater than zero.'); return; }
  if (isBlank(b.donorEmail)) { res.status(400).send('Donor email is required for a receipt.'); return; }
  const fund: any = await queryOne('SELECT * FROM funds WHERE id = ?', [toInt(b.fundId)]);
  if (!fund || !fund.isActive) { res.status(400).send('This fund is not currently accepting donations.'); return; }

  let memberId: number | null = null;
  if (req.user) memberId = req.user.memberId;
  else if (!fund.allowNonMemberDonations) { res.status(403).send('This fund only accepts donations from logged-in members.'); return; }

  const currency = isBlank(b.currency) ? 'aud' : String(b.currency).toLowerCase();
  const donationId = await insert('donations', {
    amount, currency, status: 'Pending', isRecurring: false, isAnonymous: !!b.isAnonymous, notes: b.notes ?? null,
    fundId: fund.id, memberId, donorName: b.donorName ?? '', donorEmail: b.donorEmail, donorPhone: b.donorPhone ?? null,
    eventId: toInt(b.eventId), createdAtUtc: new Date(),
  });
  const intent = await stripeService.createPaymentIntent(amount, currency, b.donorEmail,
    { donationId: String(donationId), fundId: String(fund.id) });
  await update('donations', donationId, { stripePaymentIntentId: intent.id });
  res.json({ clientSecret: intent.client_secret, donationId });
}));

paymentsRouter.post('/email-payment-link', authorize('Admin', 'Treasurer'), h(async (req, res) => {
  const b = req.body ?? {};
  const fund: any = await queryOne('SELECT * FROM funds WHERE id = ?', [toInt(b.fundId)]);
  if (!fund) { res.status(404).send('Fund not found.'); return; }
  const org: any = await getOrgSettings();
  const amount = Number(b.amount);
  const link = await stripeService.createPaymentLink(amount, org.currency ?? 'aud', fund.name,
    { fundId: String(fund.id), recipientEmail: String(b.recipientEmail ?? '') });
  const body = `<p>Hello ${htmlEscape(String(b.recipientName ?? ''))},</p><p>You've been sent a payment link for <strong>${htmlEscape(fund.name)}</strong> ($${amount.toFixed(2)}).</p><p><a href="${link.url}">Click here to pay online</a></p>`;
  const emailed = await emailSender.send(b.recipientEmail, b.recipientName ?? '', `Payment link: ${fund.name}`, body);
  let texted = false;
  if (!isBlank(b.recipientPhone))
    texted = await smsSender.send(b.recipientPhone, `Payment link for ${fund.name} ($${amount.toFixed(2)}): ${link.url}`);
  res.json({ paymentLinkUrl: link.url, emailed, texted });
}));

// Stripe calls this when a payment succeeds or fails. The body must stay RAW (unparsed) so the
// signature can be checked — app.ts mounts the raw-body parser for this path before the JSON parser.
paymentsRouter.post('/webhook', h(async (req, res) => {
  let event;
  try {
    event = stripeService.constructWebhookEvent(req.body, String(req.headers['stripe-signature'] ?? ''), config.stripe.webhookSecret);
  } catch (e) {
    console.warn('Stripe webhook signature verification failed.', (e as Error).message);
    res.status(400).end(); return;
  }

  const obj: any = event.data.object;
  const isIntentEvent = typeof obj?.id === 'string' && obj.id.startsWith('pi_');
  if (isIntentEvent) {
    const intentId: string = obj.id;
    const succeeded = event.type === 'payment_intent.succeeded';
    const failed = event.type === 'payment_intent.payment_failed';

    const donation: any = await queryOne('SELECT * FROM donations WHERE stripePaymentIntentId = ?', [intentId]);
    if (donation) {
      if (succeeded) {
        await update('donations', donation.id, {
          status: 'Succeeded',
          receiptUrl: obj.latest_charge ? `https://dashboard.stripe.com/payments/${intentId}` : donation.receiptUrl,
        });
        if (donation.eventId) await updateRegistrationPaid(donation.id);
        await issueAndEmailReceipt(donation);
      } else if (failed) {
        await update('donations', donation.id, { status: 'Failed' });
      }
    }

    const batch: any = await queryOne('SELECT * FROM program_registration_batches WHERE stripePaymentIntentId = ?', [intentId]);
    if (batch) {
      if (succeeded) await completeRegistrationBatch(batch);
      else if (failed) await update('program_registration_batches', batch.id, { status: 'Failed' });
    }

    const enrolPay: any = await queryOne('SELECT * FROM enrolment_payments WHERE stripePaymentIntentId = ?', [intentId]);
    if (enrolPay) {
      if (succeeded) await completeEnrolmentPayment(enrolPay, intentId);
      else if (failed && enrolPay.status !== 'Paid') await update('enrolment_payments', enrolPay.id, { status: 'Failed' });
    }
  }
  res.status(200).end();
}));

// A parent paid the enrolment fees by card: mark those fees paid and tell the office and the parent.
export async function completeEnrolmentPayment(pay: any, intentId: string) {
  if (pay.status === 'Paid') return; // Stripe can deliver the same event twice
  const e: any = await queryOne('SELECT * FROM program_enrolments WHERE id = ?', [pay.programEnrolmentId]);
  await update('enrolment_payments', pay.id, { status: 'Paid', paidAtUtc: new Date() });
  if (!e) return;
  const today = new Date().toISOString().slice(0, 10);
  const note = `Paid online by card: $${Number(pay.totalAmount).toFixed(2)} on ${today} (Stripe ${intentId}).`;
  const patch: Record<string, any> = { officeComment: e.officeComment ? `${e.officeComment}\n${note}` : note };
  if (Number(pay.membershipAmount) > 0) { patch.membershipFeePaid = true; patch.membershipFeePaidDate = today; }
  if (Number(pay.activityAmount) > 0) { patch.activityFeePaid = true; patch.activityFeePaidDate = today; }
  await update('program_enrolments', e.id, patch);
  await syncFeeIncome(e.id, e.createdByUserId ?? 'online-payment', 'Stripe');
  const to = pay.payerEmail || e.guardian1Email;
  if (to) {
    const lines = [
      Number(pay.membershipAmount) > 0 ? `Membership fee: $${Number(pay.membershipAmount).toFixed(2)}` : '',
      Number(pay.activityAmount) > 0 ? `Activity fee: $${Number(pay.activityAmount).toFixed(2)}` : '',
    ].filter(Boolean).map(l => `<li>${l}</li>`).join('');
    await emailSender.send(to, e.guardian1Name ?? '', 'Enrolment fees received',
      `<p>Thank you. We have received your enrolment payment of <strong>$${Number(pay.totalAmount).toFixed(2)}</strong>.</p><ul>${lines}</ul><p>The office will confirm your enrolment and your children's classes.</p>`);
  }
}

async function updateRegistrationPaid(donationId: number) {
  const reg: any = await queryOne('SELECT id FROM event_registrations WHERE donationId = ?', [donationId]);
  if (reg) await update('event_registrations', reg.id, { status: 'Paid' });
}

async function completeRegistrationBatch(batch: any) {
  // Idempotent: Stripe can deliver the same event twice; don't create the children twice.
  if (batch.status === 'Paid') return;
  const member: any = await queryOne('SELECT * FROM members WHERE id = ?', [batch.registeredByMemberId]);
  const term: any = await queryOne('SELECT name FROM program_terms WHERE id = ?', [batch.programTermId]);
  const children = await query('SELECT * FROM program_registration_children WHERE batchId = ? ORDER BY childPositionInFamily', [batch.id]);
  await update('program_registration_batches', batch.id, { status: 'Paid', paidAtUtc: new Date() });
  for (const c of children) {
    const pid = await insert('program_participants', {
      firstName: c.firstName, lastName: c.lastName, dateOfBirth: c.dateOfBirth, programGroup: c.programGroup,
      allergiesOrNotes: c.allergiesOrNotes, parentContactEmail: member?.email ?? '', parentContactPhone: member?.phone ?? '',
      enrolledDateUtc: new Date(), isActive: true, householdId: batch.householdId,
    });
    await update('program_registration_children', c.id, { programParticipantId: pid });
  }
  if (member) {
    const names = children.map(c => `${c.firstName} ${c.lastName}`).join(', ');
    await emailSender.send(member.email, member.firstName, `Registration confirmed — ${term?.name ?? ''}`,
      `<p>Thank you! Registration is confirmed for: <strong>${htmlEscape(names)}</strong>.</p><p>Total paid: ${Number(batch.totalAmount).toFixed(2)} AUD.</p>`);
  }
}

export async function nextNumber(prefix: string, table: string, dateCol: string): Promise<string> {
  const year = new Date().getUTCFullYear();
  const from = new Date(Date.UTC(year, 0, 1)), to = new Date(Date.UTC(year + 1, 0, 1));
  const count = (await scalar<number>(`SELECT COUNT(*) FROM ${table} WHERE ${dateCol} >= ? AND ${dateCol} < ?`, [from, to])) ?? 0;
  return `${prefix}-${year}-${String(count + 1).padStart(4, '0')}`;
}

async function issueAndEmailReceipt(donation: any) {
  const already = await scalar('SELECT id FROM receipts WHERE donationId = ?', [donation.id]);
  if (already) return; // webhook retry
  const receiptNumber = await nextNumber('RCPT', 'receipts', 'issuedAtUtc');
  const org: any = await getOrgSettings();
  const fund: any = await queryOne('SELECT name FROM funds WHERE id = ?', [donation.fundId]);
  const pdf = await pdfService.generateReceiptPdf({
    orgName: org.name, orgAddress: org.address, receiptNumber, issuedAtUtc: new Date(),
    donorName: donation.isAnonymous ? 'Anonymous' : donation.donorName, donorEmail: donation.donorEmail,
    fundName: fund?.name ?? '', amount: donation.amount, currency: donation.currency, footerText: org.receiptFooterText,
  });
  const emailed = await emailSender.send(donation.donorEmail, donation.donorName, `Your receipt ${receiptNumber}`,
    '<p>Thank you for your generous contribution. Your receipt is attached.</p>', { filename: `${receiptNumber}.pdf`, content: pdf });
  await insert('receipts', { receiptNumber, donationId: donation.id, issuedAtUtc: new Date(), emailedSuccessfully: emailed });
}

paymentsRouter.get('/:donationId/status', h(async (req, res) => {
  const d = await queryOne(
    `SELECT d.id, d.amount, d.currency, d.status, d.createdAtUtc, f.name AS fundName,
            CASE WHEN d.isAnonymous=1 THEN 'Anonymous' ELSE d.donorName END AS donorName, d.isAnonymous, d.receiptUrl
       FROM donations d JOIN funds f ON f.id = d.fundId WHERE d.id = ?`, [req.params.donationId]);
  if (!d) { res.status(404).end(); return; }
  res.json(d);
}));
