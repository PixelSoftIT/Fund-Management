import { Request } from 'express';
import { insert } from '../db';
import { clientIp } from '../auth';

// Records who did what (finance, invoicing, notifications, enrolments...).
export async function audit(req: Request, action: string, entityType: string, entityId: string | number | null, details: string | null) {
  await insert('audit_logs', {
    userId: req.user?.id ?? 'unknown',
    userEmail: req.user?.email || 'unknown',
    action,
    entityType,
    entityId: entityId === null ? null : String(entityId),
    details,
    ipAddress: clientIp(req) ?? null,
    timestampUtc: new Date(),
  });
}
