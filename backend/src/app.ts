import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { config } from './config';
import { authRouter } from './routes/auth';
import { adminRouter } from './routes/admin';
import { settingsRouter } from './routes/settings';
import { fundsRouter } from './routes/funds';
import { projectsRouter } from './routes/projects';
import { membersRouter } from './routes/members';
import { contactsRouter } from './routes/contacts';
import { eventsRouter } from './routes/events';
import { paymentsRouter } from './routes/payments';
import { receiptsRouter } from './routes/receipts';
import { invoicesRouter } from './routes/invoices';
import { notificationsRouter } from './routes/notifications';
import { meetingsRouter } from './routes/meetings';
import { financeRouter } from './routes/finance';
import { programsRouter } from './routes/programs';
import { reportsRouter } from './routes/reports';
import { attendanceRouter } from './routes/attendance';
import { refreshmentsRouter } from './routes/refreshments';
import { myEnrolmentsRouter } from './routes/myEnrolments';
import { enrolmentsRouter } from './routes/enrolments';
import { newsRouter } from './routes/news';

// Per-endpoint limits copied from the old appsettings (IpRateLimiting). The same client IP is
// counted per rule; behind Render's proxy the real IP comes from X-Forwarded-For (trust proxy).
const limiter = (windowMs: number, limit: number) =>
  rateLimit({ windowMs, limit, standardHeaders: true, legacyHeaders: false, message: 'Too many requests. Please try again shortly.' });
const MIN = 60_000;

export function createApp(opts: { rateLimits?: boolean } = {}) {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    // The API only returns data and files: it is never shown inside another site's page, and its answers are not cached.
    res.setHeader('Content-Security-Policy', "frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    if (_req.path.startsWith('/api')) res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/health', (_req, res) => { res.json({ status: 'healthy' }); });

  app.use(cors({ origin: config.allowedOrigins, credentials: true }));

  // Stripe's signature check needs the exact raw bytes, so this path skips the JSON parser.
  app.use('/api/payments/webhook', express.raw({ type: '*/*', limit: '1mb' }));
  app.use(express.json({ limit: '2mb' }));

  if (opts.rateLimits !== false) {
    // Each limiter is created ONCE (it keeps its own counters); POST-only rules skip other methods.
    const postOnly = (path: string, windowMs: number, limit: number) => {
      const l = limiter(windowMs, limit);
      app.use(path, (req, res, next) => (req.method === 'POST' ? l(req, res, next) : next()));
    };
    postOnly('/api/auth/login', 5 * MIN, 10);
    postOnly('/api/auth/register', 60 * MIN, 10);
    postOnly('/api/auth/forgot-password', 15 * MIN, 5);
    postOnly('/api/auth/refresh', MIN, 20);
    postOnly('/api/payments/create-intent', MIN, 20);
    postOnly('/api/notifications/send', MIN, 5);
    postOnly('/api/invoices', MIN, 15);
    // Everything else: 120 requests/minute/IP (Stripe's webhook is exempt - it comes from Stripe's servers).
    const general = limiter(MIN, 120);
    app.use('/api', (req, res, next) => (req.path.startsWith('/payments/webhook') || req.path === '/attendance/scan' ? next() : general(req, res, next)));
  }

  app.use('/api/auth', authRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/settings', settingsRouter);
  app.use('/api/funds', fundsRouter);
  app.use('/api/projects', projectsRouter);
  app.use('/api/members', membersRouter);
  app.use('/api/contacts', contactsRouter);
  app.use('/api/events', eventsRouter);
  app.use('/api/news', newsRouter);
  app.use('/api/payments', paymentsRouter);
  app.use('/api/receipts', receiptsRouter);
  app.use('/api/invoices', invoicesRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/meetings', meetingsRouter);
  app.use('/api/finance', financeRouter);
  app.use('/api/reports', reportsRouter);
  app.use('/api/enrolments', enrolmentsRouter);
  app.use('/api/attendance', attendanceRouter);
  app.use('/api/refreshments', refreshmentsRouter);
  app.use('/api/my-enrolments', myEnrolmentsRouter);
  app.use('/api', programsRouter);

  app.use((_req, res) => { res.status(404).end(); });

  // Last resort: log the real error, show the caller a generic one (never leak SQL/stack traces).
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    if (err?.type === 'entity.parse.failed') { res.status(400).send('Invalid JSON in request body.'); return; }
    // Bad user input that the database refuses (text too long, impossible value): a 400, not a crash.
    if (['ER_DATA_TOO_LONG', 'ER_WARN_DATA_OUT_OF_RANGE', 'ER_TRUNCATED_WRONG_VALUE', 'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD', 'ER_DATA_OUT_OF_RANGE'].includes(err?.code)) {
      res.status(400).send('One of the values is too long or not valid.'); return;
    }
    console.error(err);
    if (!res.headersSent) res.status(500).send('An unexpected error occurred.');
  });
  return app;
}
