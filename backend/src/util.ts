import { Request, Response, NextFunction, RequestHandler } from 'express';

// Wraps an async route handler so a thrown error reaches the error middleware (Express 5 does this
// natively, but being explicit keeps the intent obvious).
export const h = (fn: (req: Request, res: Response, next: NextFunction) => Promise<any>): RequestHandler =>
  (req, res, next) => { fn(req, res, next).catch(next); };

// ---- Date helpers -------------------------------------------------------------------------

export const nowUtc = () => new Date();

// "yyyy-MM-dd" for DATE columns
export function dateOnly(d: Date = new Date()): string {
  return d.toISOString().slice(0, 10);
}

// Accepts ISO strings with or without a zone; no zone means UTC (the API stores UTC everywhere).
export function parseDateTime(v: any): Date | null {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) return v;
  let s = String(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) s += 'T00:00:00Z';
  else if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(s)) s += 'Z';
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

export function parseDateOnly(v: any): string | null {
  if (v === null || v === undefined || v === '') return null;
  const s = String(v).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

// ---- Misc -------------------------------------------------------------------------------

export const blankToNull = (v: any): string | null =>
  v === null || v === undefined || String(v).trim() === '' ? null : String(v).trim();

export const isBlank = (v: any): boolean => v === null || v === undefined || String(v).trim() === '';

export const toInt = (v: any): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = parseInt(String(v), 10);
  return isNaN(n) ? null : n;
};

export const money = (n: number) => (Math.round((n + Number.EPSILON) * 100) / 100);

// Case-insensitive match against an allowed list; returns the canonical spelling or null.
export function matchEnum<T extends string>(value: any, allowed: readonly T[]): T | null {
  if (value === null || value === undefined) return null;
  const s = String(value).toLowerCase();
  return allowed.find(a => a.toLowerCase() === s) ?? null;
}

export const ENUMS = {
  OrganizationType: ['Temple', 'Church', 'Mosque', 'Synagogue', 'Ngo', 'CommunityCenter', 'Other'],
  ProjectStatus: ['Planned', 'InProgress', 'OnHold', 'Completed', 'Cancelled'],
  MemberRole: ['HeadOfHousehold', 'Spouse', 'Adult', 'Volunteer', 'ClergyOrLeader', 'BoardMember'],
  InvoiceStatus: ['Draft', 'Sent', 'Paid', 'Overdue', 'Void'],
  MeetingType: ['Board', 'Committee', 'General', 'Volunteer', 'Other'],
  MeetingStatus: ['Scheduled', 'Completed', 'Cancelled'],
  IncomeMethod: ['Cash', 'Check', 'BankTransfer', 'Stripe', 'Grant', 'Other'],
  NotificationCategory: ['General', 'Payments', 'Events', 'Meetings', 'Finance', 'Urgent'],
  NotificationChannel: ['Email', 'Sms', 'Both'],
} as const;

export const ROLES = ['Admin', 'Treasurer', 'Secretary', 'ProgramCoordinator', 'Member'] as const;

// ---- CSV ---------------------------------------------------------------------------------

export function csvField(field: string | number | null | undefined): string {
  const s = field === null || field === undefined ? '' : String(field);
  if (s === '') return '';
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
export const csvRow = (...fields: Array<string | number | null | undefined>) => fields.map(csvField).join(',');

export function fmtDateTimeMinute(iso: string): string {
  return iso.slice(0, 10) + ' ' + iso.slice(11, 16);
}

export function htmlEscape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function formatLongDate(d: string | Date): string {
  const dt = typeof d === 'string' ? new Date(d.length === 10 ? d + 'T00:00:00Z' : d) : d;
  return dt.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}
export function formatShortDate(d: string | Date): string {
  const dt = typeof d === 'string' ? new Date(d.length === 10 ? d + 'T00:00:00Z' : d) : d;
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

// Express 5 no longer allows regex inside route paths, so numeric-only ids are enforced here:
// a non-numeric id falls through to a 404, like ASP.NET's {id:int} constraint did.
export function intParams(router: { param: (name: string, fn: any) => any }, ...names: string[]) {
  for (const n of names)
    router.param(n, (_req: Request, _res: Response, next: NextFunction, value: string) => {
      if (/^\d+$/.test(value)) next(); else next('route');
    });
}
