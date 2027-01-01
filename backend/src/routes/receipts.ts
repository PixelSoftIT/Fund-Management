import { Router } from 'express';
import { query, queryOne, update } from '../db';
import { authorize } from '../auth';
import { emailSender } from '../services/email';
import { pdfService } from '../services/pdf';
import { getOrgSettings } from './settings';
import { h, intParams } from '../util';

export const receiptsRouter = Router();
intParams(receiptsRouter, 'id');

receiptsRouter.get('/', authorize('Admin', 'Treasurer'), h(async (_req, res) => {
  res.json(await query(
    `SELECT r.id, r.receiptNumber, r.issuedAtUtc, r.emailedSuccessfully, d.amount, d.donorName, f.name AS fundName
       FROM receipts r LEFT JOIN donations d ON d.id = r.donationId LEFT JOIN funds f ON f.id = d.fundId
      ORDER BY r.issuedAtUtc DESC`));
}));

async function loadReceipt(id: any) {
  return queryOne(
    `SELECT r.id, r.receiptNumber, r.issuedAtUtc, d.amount, d.currency, d.donorName, d.donorEmail, d.isAnonymous, d.memberId, f.name AS fundName
       FROM receipts r JOIN donations d ON d.id = r.donationId LEFT JOIN funds f ON f.id = d.fundId WHERE r.id = ?`, [id]);
}

async function renderReceipt(r: any) {
  const org: any = await getOrgSettings();
  return pdfService.generateReceiptPdf({
    orgName: org.name, orgAddress: org.address, receiptNumber: r.receiptNumber, issuedAtUtc: r.issuedAtUtc,
    donorName: r.isAnonymous ? 'Anonymous' : r.donorName, donorEmail: r.donorEmail, fundName: r.fundName ?? '',
    amount: r.amount, currency: r.currency, footerText: org.receiptFooterText,
  });
}

receiptsRouter.get('/:id/pdf', authorize(), h(async (req, res) => {
  const r: any = await loadReceipt(req.params.id);
  if (!r) { res.status(404).end(); return; }
  // Finance staff can open any receipt; everyone else only their own (the old API let any signed-in user open any receipt).
  const staff = req.user!.roles.some(x => x === 'Admin' || x === 'Treasurer');
  if (!staff && !(r.memberId !== null && r.memberId === req.user!.memberId)) { res.status(403).end(); return; }
  res.contentType('application/pdf').attachment(`${r.receiptNumber}.pdf`).send(await renderReceipt(r));
}));

receiptsRouter.post('/:id/resend', authorize('Admin', 'Treasurer'), h(async (req, res) => {
  const r: any = await loadReceipt(req.params.id);
  if (!r) { res.status(404).end(); return; }
  const pdf = await renderReceipt(r);
  const sent = await emailSender.send(r.donorEmail, r.donorName, `Your receipt ${r.receiptNumber}`,
    '<p>Please find your donation receipt attached. Thank you for your generosity.</p>', { filename: `${r.receiptNumber}.pdf`, content: pdf });
  await update('receipts', r.id, { emailedSuccessfully: sent });
  if (sent) res.status(204).end(); else res.status(502).send('Could not resend — check email provider configuration.');
}));
