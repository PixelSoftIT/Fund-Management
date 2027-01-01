import { Router } from 'express';
import crypto from 'crypto';
import { exec, insert, query, queryOne, update } from '../db';
import {
  authorize, clientIp, createToken, hashPassword, passwordErrors, randomToken, sha256Hex, verifyPassword,
} from '../auth';
import { config } from '../config';
import { emailSender } from '../services/email';
import { h, htmlEscape, isBlank } from '../util';

export const authRouter = Router();

const MAX_FAILED = 5;
const LOCKOUT_MINUTES = 15;

export async function getRoles(userId: string): Promise<string[]> {
  const rows = await query<{ role: string }>('SELECT role FROM user_roles WHERE userId = ? ORDER BY role', [userId]);
  return rows.map(r => r.role);
}

export const normEmail = (e: string) => String(e ?? '').trim().toLowerCase();
export const findUserByEmail = (email: string) => queryOne('SELECT * FROM users WHERE email = ?', [normEmail(email)]);

async function authResponse(user: any, roles: string[], req: any) {
  const { token, expiresAtUtc } = createToken(user, roles);
  const refreshToken = await issueRefreshToken(user.id, clientIp(req));
  return { token, expiresAtUtc, refreshToken, fullName: user.fullName, email: user.email, roles, memberId: user.memberId ?? null };
}

async function issueRefreshToken(userId: string, ip?: string): Promise<string> {
  const raw = randomToken(64);
  await insert('refresh_tokens', {
    userId, tokenHash: sha256Hex(raw), createdAtUtc: new Date(),
    expiresAtUtc: new Date(Date.now() + 30 * 24 * 3600 * 1000), createdByIp: ip ?? null,
  });
  return raw;
}

// Self-service sign-up. New accounts only ever get the "Member" role.
authRouter.post('/register', h(async (req, res) => {
  const { fullName, email, password, phone } = req.body ?? {};
  if (isBlank(email) || isBlank(fullName) || typeof password !== 'string') {
    res.status(400).send('Full name, email and password are required.'); return;
  }
  const e = normEmail(email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) { res.status(400).json(['Email is invalid.']); return; }
  if (await findUserByEmail(e)) { res.status(409).send('An account with this email already exists.'); return; }
  const errors = passwordErrors(password);
  if (errors.length) { res.status(400).json(errors); return; }

  const id = crypto.randomUUID();
  await insert('users', {
    id, email: e, passwordHash: await hashPassword(password), fullName: String(fullName).trim(),
    phoneNumber: phone ?? null, isActive: true, createdAtUtc: new Date(),
  });
  await insert('user_roles', { userId: id, role: 'Member' });
  const user = await findUserByEmail(e);
  res.json(await authResponse(user, ['Member'], req));
}));

authRouter.post('/login', h(async (req, res) => {
  const { email, password } = req.body ?? {};
  const bad = () => res.status(401).send('Invalid email or password.');
  if (isBlank(email) || typeof password !== 'string') { bad(); return; }
  const user: any = await findUserByEmail(email);
  if (!user || !user.isActive) { bad(); return; }

  if (user.lockoutEndUtc && new Date(user.lockoutEndUtc) > new Date()) {
    console.warn(`Login refused, account locked out: ${user.email}`);
    bad(); return;
  }
  if (!(await verifyPassword(password, user.passwordHash))) {
    const count = user.failedAccessCount + 1;
    if (count >= MAX_FAILED) {
      await update('users', user.id, { failedAccessCount: 0, lockoutEndUtc: new Date(Date.now() + LOCKOUT_MINUTES * 60000) });
      console.warn(`Account locked out due to repeated failed logins: ${user.email}`);
    } else {
      await update('users', user.id, { failedAccessCount: count });
    }
    bad(); return;
  }
  if (user.failedAccessCount || user.lockoutEndUtc) await update('users', user.id, { failedAccessCount: 0, lockoutEndUtc: null });
  res.json(await authResponse(user, await getRoles(user.id), req));
}));

// Swaps a valid refresh token for a new access token + a new refresh token (rotation).
authRouter.post('/refresh', h(async (req, res) => {
  const raw = req.body?.refreshToken;
  if (typeof raw !== 'string' || !raw) { res.status(401).send('Refresh token is invalid or has expired.'); return; }
  const hash = sha256Hex(raw);
  const stored: any = await queryOne('SELECT * FROM refresh_tokens WHERE tokenHash = ?', [hash]);
  const active = stored && !stored.revokedAtUtc && new Date(stored.expiresAtUtc) > new Date();
  if (!active) { res.status(401).send('Refresh token is invalid or has expired.'); return; }
  const user: any = await queryOne('SELECT * FROM users WHERE id = ?', [stored.userId]);
  if (!user || !user.isActive) { res.status(401).end(); return; }

  const newRefresh = await issueRefreshToken(user.id, clientIp(req));
  await update('refresh_tokens', stored.id, { revokedAtUtc: new Date(), replacedByTokenHash: sha256Hex(newRefresh) });
  const roles = await getRoles(user.id);
  const { token, expiresAtUtc } = createToken(user, roles);
  res.json({ token, expiresAtUtc, refreshToken: newRefresh, fullName: user.fullName, email: user.email, roles, memberId: user.memberId ?? null });
}));

authRouter.post('/logout', authorize(), h(async (req, res) => {
  const raw = req.body?.refreshToken;
  if (typeof raw === 'string' && raw)
    await exec('UPDATE refresh_tokens SET revokedAtUtc = ? WHERE tokenHash = ? AND revokedAtUtc IS NULL', [new Date(), sha256Hex(raw)]);
  res.status(204).end();
}));

// Always answers 200 so it can't be used to discover which emails have accounts.
authRouter.post('/forgot-password', h(async (req, res) => {
  const user: any = isBlank(req.body?.email) ? null : await findUserByEmail(req.body.email);
  if (user && user.isActive) {
    const token = crypto.randomBytes(32).toString('hex');
    await insert('password_reset_tokens', {
      userId: user.id, tokenHash: sha256Hex(token), expiresAtUtc: new Date(Date.now() + 60 * 60 * 1000),
    });
    const link = config.frontendUrl
      ? `${config.frontendUrl}/reset-password?email=${encodeURIComponent(user.email)}&token=${encodeURIComponent(token)}` : null;
    const body = `<p>Use this token to reset your password: <code>${htmlEscape(token)}</code></p>` +
      (link ? `<p>Or open this link: <a href="${htmlEscape(link)}">${htmlEscape(link)}</a></p>` : '') +
      `<p>The token is valid for one hour. If you didn't request this, you can safely ignore this email.</p>`;
    await emailSender.send(user.email, user.fullName, 'Reset your password', body);
  }
  res.json({ message: 'If an account exists for that email, a reset link has been sent.' });
}));

authRouter.post('/reset-password', h(async (req, res) => {
  const { email, token, newPassword } = req.body ?? {};
  const user: any = isBlank(email) ? null : await findUserByEmail(email);
  if (!user || typeof token !== 'string' || typeof newPassword !== 'string') { res.status(400).send('Invalid request.'); return; }
  const stored: any = await queryOne(
    'SELECT * FROM password_reset_tokens WHERE tokenHash = ? AND userId = ? AND usedAtUtc IS NULL AND expiresAtUtc > ?',
    [sha256Hex(token), user.id, new Date()]);
  if (!stored) { res.status(400).json(['Invalid token.']); return; }
  const errors = passwordErrors(newPassword);
  if (errors.length) { res.status(400).json(errors); return; }

  await update('users', user.id, { passwordHash: await hashPassword(newPassword), failedAccessCount: 0, lockoutEndUtc: null });
  await update('password_reset_tokens', stored.id, { usedAtUtc: new Date() });
  // A stolen session must not survive a password change.
  await exec('UPDATE refresh_tokens SET revokedAtUtc = ? WHERE userId = ? AND revokedAtUtc IS NULL', [new Date(), user.id]);
  res.status(204).end();
}));
