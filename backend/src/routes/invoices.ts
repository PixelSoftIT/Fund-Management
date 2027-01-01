import { Router } from 'express';
import { exec, insert, query, queryOne, scalar, update, withTx } from '../db';
import { authorize } from '../auth';
import { emailSender } from '../services/email';
import { pdfService } from '../services/pdf';
import { stripeService } from '../services/stripe';
import { audit } from '../services/audit';
import { getOrgSettings } from './settings';
import { nextNumber } from './payments';
import { dateOnly, formatLongDate, h, htmlEscape, intParams, matchEnum, ENUMS, parseDateOnly, toInt } from '../util';

export const invoicesRouter = Router();
intParams(invoicesRouter, 'id');
invoicesRouter.use(authorize('Admin', 'Treasurer'));

async function invoiceDtos(where: string, params: any[]) {
  const invoices = await query(`SELECT * FROM invoices ${where} ORDER BY createdAtUtc DESC, id DESC`, params);
  if (!invoices.length) return [];
  const items = await query('SELECT * FROM invoice_line_items WHERE invoiceId IN (?) ORDER BY id', [invoices.map(i => i.id)]);
  return invoices.map(i => {
    const li = items.filter(x => x.invoiceId === i.id);
    return {
      id: i.id, invoiceNumber: i.invoiceNumber, status: i.status, billToName: i.billToName, billToEmail: i.billToEmail,
      issueDate: i.issueDate, dueDate: i.dueDate, total: li.reduce((s, x) => s + x.quantity * x.unitPrice, 0),
      notes: i.notes, stripePaymentLinkUrl: i.stripePaymentLinkUrl, sentAtUtc: i.sentAtUtc,
      lineItems: li.map(x => ({ description: x.description, quantity: x.quantity, unitPrice: x.unitPrice })),
    };
  });
}

invoicesRouter.get('/', h(async (req, res) => {
  const status = matchEnum(req.query.status, ENUMS.InvoiceStatus);
  res.json(await invoiceDtos(status ? 'WHERE status = ?' : '', status ? [status] : []));
}));

invoicesRouter.get('/:id', h(async (req, res) => {
  const [dto] = await invoiceDtos('WHERE id = ?', [req.params.id]);
  if (!dto) { res.status(404).end(); return; }
  res.json(dto);
}));

invoicesRouter.post('/', h(async (req, res) => {
  const b = req.body ?? {};
  const items: any[] = Array.isArray(b.lineItems) ? b.lineItems : [];
  if (items.length === 0) { res.status(400).send('An invoice needs at least one line item.'); return; }
  const dueDate = parseDateOnly(b.dueDate);
  if (!dueDate) { res.status(400).send('A valid due date is required.'); return; }

  const invoiceNumber = await nextNumber('INV', 'invoices', 'createdAtUtc');
  let linkId: string | null = null, linkUrl: string | null = null;
  if (b.createPaymentLink) {
    const total = items.reduce((s, l) => s + Number(l.quantity) * Number(l.unitPrice), 0);
    const org: any = await getOrgSettings();
    const link = await stripeService.createPaymentLink(total, org.currency ?? 'aud', `Invoice ${invoiceNumber}`, { invoiceReference: invoiceNumber });
    linkId = link.id; linkUrl = link.url;
  }
  const id = await withTx(async conn => {
    const iid = await insert('invoices', {
      invoiceNumber, status: 'Draft', memberId: toInt(b.memberId), contactId: toInt(b.contactId),
      billToName: b.billToName ?? '', billToEmail: b.billToEmail ?? '', issueDate: dateOnly(), dueDate,
      notes: b.notes ?? null, fundId: toInt(b.fundId), projectId: toInt(b.projectId),
      stripePaymentLinkId: linkId, stripePaymentLinkUrl: linkUrl, createdAtUtc: new Date(),
    }, conn);
    for (const li of items)
      await insert('invoice_line_items', { invoiceId: iid, description: li.description ?? '', quantity: toInt(li.quantity) ?? 1, unitPrice: Number(li.unitPrice) || 0 }, conn);
    return iid;
  });
  await audit(req, 'Invoice.Create', 'Invoice', id, invoiceNumber);
  res.json((await invoiceDtos('WHERE id = ?', [id]))[0]);
}));

async function renderInvoice(inv: any, items: any[]) {
  const org: any = await getOrgSettings();
  return pdfService.generateInvoicePdf({
    orgName: org.name, orgAddress: org.address, invoiceNumber: inv.invoiceNumber, issueDate: inv.issueDate, dueDate: inv.dueDate,
    billToName: inv.billToName, billToEmail: inv.billToEmail,
    lineItems: items.map(l => ({ description: l.description, quantity: l.quantity, unitPrice: l.unitPrice })),
    notes: inv.notes, paymentLinkUrl: inv.stripePaymentLinkUrl,
  });
}

invoicesRouter.post('/:id/send', h(async (req, res) => {
  const inv: any = await queryOne('SELECT * FROM invoices WHERE id = ?', [req.params.id]);
  if (!inv) { res.status(404).end(); return; }
  const items = await query('SELECT * FROM invoice_line_items WHERE invoiceId = ? ORDER BY id', [inv.id]);
  const pdf = await renderInvoice(inv, items);
  const total = items.reduce((s, l) => s + l.quantity * l.unitPrice, 0);
  const html = `
            <p>Hello ${htmlEscape(inv.billToName)},</p>
            <p>You have a new invoice (${inv.invoiceNumber}) for <strong>${total.toFixed(2)}</strong>, due ${formatLongDate(inv.dueDate)}.</p>
            ${inv.stripePaymentLinkUrl ? `<p><a href="${inv.stripePaymentLinkUrl}">Click here to pay online</a></p>` : ''}
            <p>A copy of the invoice is attached.</p>`;
  const sent = await emailSender.send(inv.billToEmail, inv.billToName, `Invoice ${inv.invoiceNumber}`, html,
    { filename: `${inv.invoiceNumber}.pdf`, content: pdf });
  await update('invoices', inv.id, { status: 'Sent', sentAtUtc: new Date() });
  await audit(req, 'Invoice.Send', 'Invoice', inv.id, `To=${inv.billToEmail}, EmailSent=${sent}`);
  if (sent) res.status(204).end();
  else res.status(502).send('Invoice was saved but the email could not be sent — check email provider configuration.');
}));

invoicesRouter.get('/:id/pdf', h(async (req, res) => {
  const inv: any = await queryOne('SELECT * FROM invoices WHERE id = ?', [req.params.id]);
  if (!inv) { res.status(404).end(); return; }
  const items = await query('SELECT * FROM invoice_line_items WHERE invoiceId = ? ORDER BY id', [inv.id]);
  res.contentType('application/pdf').attachment(`${inv.invoiceNumber}.pdf`).send(await renderInvoice(inv, items));
}));

invoicesRouter.post('/:id/void', h(async (req, res) => {
  if (!(await scalar('SELECT id FROM invoices WHERE id = ?', [req.params.id]))) { res.status(404).end(); return; }
  await update('invoices', req.params.id, { status: 'Void' });
  res.status(204).end();
}));
