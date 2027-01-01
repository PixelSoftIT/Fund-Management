import fs from 'fs';
import path from 'path';

// All configuration comes from environment variables (set in the Render dashboard).
// For local development, a ".env" file in the backend folder is read too; real environment
// variables always win over the file.
(function loadDotEnv() {
  const file = path.join(process.cwd(), '.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || line.trim().startsWith('#')) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
})();

const env = process.env;

function csv(v: string | undefined): string[] {
  return (v ?? '').split(',').map(s => s.trim()).filter(Boolean);
}

export const config = {
  port: parseInt(env.PORT ?? '8080', 10),
  nodeEnv: env.NODE_ENV ?? 'development',
  databaseUrl: env.DATABASE_URL ?? '',
  // TiDB Cloud (and most hosted MySQL) require an encrypted connection. Default: on, except for localhost.
  dbSsl: env.DB_SSL,
  jwt: {
    secret: env.JWT_SECRET ?? '',
    issuer: env.JWT_ISSUER ?? 'CommunityGivingApi',
    audience: env.JWT_AUDIENCE ?? 'CommunityGivingClient',
    expiryHours: parseFloat(env.JWT_EXPIRY_HOURS ?? '8'),
  },
  stripe: {
    secretKey: env.STRIPE_SECRET_KEY ?? '',
    webhookSecret: env.STRIPE_WEBHOOK_SECRET ?? '',
  },
  email: {
    host: env.EMAIL_SMTP_HOST ?? '',
    port: parseInt(env.EMAIL_SMTP_PORT ?? '587', 10),
    username: env.EMAIL_SMTP_USERNAME ?? '',
    password: env.EMAIL_SMTP_PASSWORD ?? '',
    fromAddress: env.EMAIL_FROM_ADDRESS ?? 'noreply@yourorg.org',
    fromName: env.EMAIL_FROM_NAME ?? 'Our Community',
  },
  sms: {
    accountSid: env.SMS_TWILIO_ACCOUNT_SID ?? '',
    authToken: env.SMS_TWILIO_AUTH_TOKEN ?? '',
    fromNumber: env.SMS_TWILIO_FROM_NUMBER ?? '',
  },
  allowedOrigins: csv(env.ALLOWED_ORIGINS),
  frontendUrl: (env.FRONTEND_URL ?? '').replace(/\/$/, ''),
  // Optional: create (or promote) this account as Admin at start-up, so no SQL is needed.
  adminEmail: (env.ADMIN_EMAIL ?? '').trim().toLowerCase(),
  adminPassword: env.ADMIN_PASSWORD ?? '',
  adminName: env.ADMIN_NAME ?? 'Administrator',
  // Optional: the organization's names. Applied at start-up only while the stored name is still the
  // untouched default ('Our Community'), so changes made later in Admin > Settings are never overwritten.
  orgName: (env.ORG_NAME ?? '').trim(),
  orgShortName: (env.ORG_SHORT_NAME ?? '').trim(),
  // Heading printed at the top of the enrolment form (the issuing body, as on the paper form).
  enrolmentFormHeader: (env.ENROLMENT_FORM_HEADER ?? '').trim() || 'Buddhist Srilankan Association of Victoria',
  // TESTING ONLY: when true, every start clears the sample tables and reloads seed/community-giving-test-data.sql
  seedTestData: ['true', 'reload'].includes((env.SEED_TEST_DATA ?? '').trim().toLowerCase()),
  // SEED_TEST_DATA=true loads the sample data ONCE (a marker is stored). SEED_TEST_DATA=reload wipes and reloads it.
  seedReload: (env.SEED_TEST_DATA ?? '').trim().toLowerCase() === 'reload',
};

export function validateConfig(): void {
  const problems: string[] = [];
  if (!config.databaseUrl) problems.push('DATABASE_URL is not set.');
  if (config.jwt.secret.length < 32) problems.push('JWT_SECRET must be set to a random string of at least 32 characters.');
  if (problems.length) throw new Error('Configuration problem(s):\n - ' + problems.join('\n - '));
}
