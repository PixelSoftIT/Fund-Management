import twilio from 'twilio';
import { config } from '../config';

export const smsSender = {
  async send(toPhone: string, body: string): Promise<boolean> {
    const c = config.sms;
    if (!c.accountSid.trim() || !c.authToken.trim() || !c.fromNumber.trim()) {
      console.warn(`SMS not configured (SMS_TWILIO_* missing) - skipping send to ${toPhone}`);
      return false;
    }
    try {
      const client = twilio(c.accountSid, c.authToken);
      await client.messages.create({ body, from: c.fromNumber, to: toPhone });
      return true;
    } catch (e) {
      console.error(`Failed to send SMS to ${toPhone}`, e);
      return false;
    }
  },
};
