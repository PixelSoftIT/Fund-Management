import nodemailer from 'nodemailer';
import { config } from '../config';

export interface EmailAttachment { filename: string; content: Buffer }

// Exported as an object (not a bare function) so tests can swap `send` for a recorder.
export const emailSender = {
  // Returns true when handed to the SMTP server, false when email is not configured or fails.
  async send(toEmail: string, toName: string, subject: string, htmlBody: string, attachment?: EmailAttachment): Promise<boolean> {
    const c = config.email;
    if (!c.host.trim()) {
      console.warn(`Email not configured (EMAIL_SMTP_HOST missing) - skipping send to ${toEmail}: ${subject}`);
      return false;
    }
    try {
      const transport = nodemailer.createTransport({
        host: c.host,
        port: c.port,
        secure: c.port === 465,       // 465 = implicit TLS; 587 = STARTTLS (required below)
        requireTLS: c.port !== 465,
        auth: c.username ? { user: c.username, pass: c.password } : undefined,
      });
      await transport.sendMail({
        from: { name: c.fromName, address: c.fromAddress },
        to: { name: toName, address: toEmail },
        subject,
        html: htmlBody,
        attachments: attachment ? [{ filename: attachment.filename, content: attachment.content, contentType: 'application/pdf' }] : [],
      });
      return true;
    } catch (e) {
      console.error(`Failed to send email to ${toEmail}`, e);
      return false;
    }
  },
};
