import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Request, Response, NextFunction, RequestHandler } from 'express';
import { config } from './config';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  memberId: number | null;
  roles: string[];
}

declare global {
  namespace Express {
    interface Request { user?: AuthUser }
  }
}

// ---------- Passwords (same rules as the ASP.NET Identity setup) ----------

export function passwordErrors(pw: string): string[] {
  const errors: string[] = [];
  if (!pw || pw.length < 10) errors.push('Passwords must be at least 10 characters.');
  if (!/[^a-zA-Z0-9]/.test(pw ?? '')) errors.push("Passwords must have at least one non alphanumeric character.");
  if (!/[0-9]/.test(pw ?? '')) errors.push("Passwords must have at least one digit ('0'-'9').");
  if (!/[A-Z]/.test(pw ?? '')) errors.push("Passwords must have at least one uppercase ('A'-'Z').");
  return errors;
}

export const hashPassword = (pw: string) => bcrypt.hash(pw, 11);
export const verifyPassword = (pw: string, hash: string) => bcrypt.compare(pw, hash);

export const sha256Hex = (s: string) => crypto.createHash('sha256').update(s, 'utf8').digest('hex').toUpperCase();
export const randomToken = (bytes = 64) => crypto.randomBytes(bytes).toString('base64');

// ---------- JWT ----------

export function createToken(user: { id: string; email: string; fullName: string; memberId: number | null }, roles: string[]) {
  const expiresAt = new Date(Date.now() + config.jwt.expiryHours * 3600 * 1000);
  const claims: Record<string, any> = {
    email: user.email,
    fullName: user.fullName,
    role: roles,
  };
  if (user.memberId !== null && user.memberId !== undefined) claims.memberId = String(user.memberId);
  const token = jwt.sign(claims, config.jwt.secret, {
    algorithm: 'HS256',
    subject: user.id,
    issuer: config.jwt.issuer,
    audience: config.jwt.audience,
    expiresIn: Math.floor(config.jwt.expiryHours * 3600),
    jwtid: crypto.randomUUID(),
  });
  return { token, expiresAtUtc: expiresAt.toISOString() };
}

function readUser(req: Request): AuthUser | null {
  const header = req.headers.authorization;
  if (!header || !header.toLowerCase().startsWith('bearer ')) return null;
  try {
    const p: any = jwt.verify(header.slice(7).trim(), config.jwt.secret, {
      algorithms: ['HS256'],
      issuer: config.jwt.issuer,
      audience: config.jwt.audience,
      clockTolerance: 120,
    });
    const roles = Array.isArray(p.role) ? p.role : p.role ? [p.role] : [];
    return {
      id: p.sub,
      email: p.email ?? '',
      fullName: p.fullName ?? '',
      memberId: p.memberId ? parseInt(p.memberId, 10) : null,
      roles,
    };
  } catch {
    return null;
  }
}

// Attaches req.user when a valid token is present; never rejects (for endpoints open to everyone).
export const optionalAuth: RequestHandler = (req, _res, next) => {
  const u = readUser(req);
  if (u) req.user = u;
  next();
};

// Requires a valid token; with roles, the user must hold at least one of them.
export function authorize(...roles: string[]): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const u = readUser(req);
    if (!u) { res.status(401).end(); return; }
    req.user = u;
    if (roles.length && !roles.some(r => u.roles.includes(r))) { res.status(403).end(); return; }
    next();
  };
}

export const clientIp = (req: Request) => req.ip ?? req.socket.remoteAddress ?? undefined;
