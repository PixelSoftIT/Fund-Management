import Stripe from 'stripe';
import { config } from '../config';

let client: Stripe | undefined;
function stripe(): Stripe {
  if (!config.stripe.secretKey) throw new Error('Stripe is not configured (STRIPE_SECRET_KEY missing).');
  if (!client) client = new Stripe(config.stripe.secretKey);
  return client;
}

const cents = (amount: number) => Math.round(amount * 100);

// An object so tests can replace the methods without calling the real Stripe API.
export const stripeService = {
  async createPaymentIntent(amount: number, currency: string, donorEmail: string, metadata: Record<string, string>) {
    return stripe().paymentIntents.create({
      amount: cents(amount),
      currency,
      receipt_email: donorEmail,
      automatic_payment_methods: { enabled: true },
      metadata,
    });
  },

  // Creates a one-off Price + Payment Link and returns its id and URL.
  async createPaymentLink(amount: number, currency: string, productName: string, metadata: Record<string, string>) {
    const price = await stripe().prices.create({
      currency,
      unit_amount: cents(amount),
      product_data: { name: productName },
    });
    const link = await stripe().paymentLinks.create({
      line_items: [{ price: price.id, quantity: 1 }],
      metadata,
    });
    return { id: link.id, url: link.url };
  },

  // Throws if the signature is wrong.
  constructWebhookEvent(rawBody: Buffer | string, signatureHeader: string, webhookSecret: string): Stripe.Event {
    return Stripe.webhooks.constructEvent(rawBody, signatureHeader, webhookSecret);
  },
};
