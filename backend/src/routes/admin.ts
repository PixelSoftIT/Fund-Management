import { Router } from 'express';
import { exec, insert, query, queryOne, scalar } from '../db';
import { authorize } from '../auth';
import { h, matchEnum, ROLES } from '../util';
import { fundSelect, FUND_RAISED_SQL } from './funds';

export const adminRouter = Router();
adminRouter.use(authorize('Admin'));

adminRouter.get('/dashboard', h(async (_req, res) => {
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const total = await scalar<number>(`SELECT COALESCE(SUM(amount),0) FROM donations WHERE status='Succeeded'`);
  const month = await scalar<number>(`SELECT COALESCE(SUM(amount),0) FROM donations WHERE status='Succeeded' AND createdAtUtc >= ?`, [monthStart]);
  const activeMembers = await scalar<number>(`SELECT COUNT(*) FROM members WHERE status='Active'`);
  const households = await scalar<number>('SELECT COUNT(*) FROM households');
  const upcoming = await scalar<number>('SELECT COUNT(*) FROM events WHERE isActive=1 AND startUtc >= ?', [now]);
  const activeProjects = await scalar<number>(`SELECT COUNT(*) FROM projects WHERE isActive=1 AND status NOT IN ('Completed','Cancelled')`);
  const topFunds = await query(`${fundSelect()} WHERE f.isActive=1 ORDER BY (${FUND_RAISED_SQL}) DESC LIMIT 5`);
  res.json({
    totalRaisedAllTime: total ?? 0, totalRaisedThisMonth: month ?? 0, activeMembers, totalHouseholds: households,
    upcomingEvents: upcoming, activeProjects, topFunds,
  });
}));


// Everyone who has signed up for a login (parents and members), including those who never enrolled anyone.
adminRouter.get('/signups', h(async (_req, res) => {
  res.json(await query(
    `SELECT u.id, u.email, u.fullName, u.phoneNumber, u.createdAtUtc, u.isActive, u.memberId, hh.householdName,
            (SELECT COUNT(*) FROM program_enrolments e WHERE e.createdByUserId = u.id OR LOWER(e.guardian1Email) = LOWER(u.email) OR LOWER(e.guardian2Email) = LOWER(u.email)) AS enrolmentCount
       FROM users u
       LEFT JOIN members m ON m.id = u.memberId
       LEFT JOIN households hh ON hh.id = m.householdId
      WHERE NOT EXISTS (SELECT 1 FROM user_roles ur WHERE ur.userId = u.id AND ur.role IN ('Admin','Treasurer','Secretary','ProgramCoordinator'))
      ORDER BY u.createdAtUtc DESC LIMIT 500`));
}));

// Staff create a household and member record for a login that has none, and link them.
adminRouter.post('/signups/:userId/household', h(async (req, res) => {
  const u: any = await queryOne('SELECT id, email, fullName, phoneNumber, memberId FROM users WHERE id = ?', [req.params.userId]);
  if (!u) { res.status(404).send('Login not found.'); return; }
  if (u.memberId) { res.status(409).send('This login already has a household.'); return; }
  const parts = String(u.fullName ?? '').trim().split(/\s+/).filter(Boolean);
  const first = parts.length > 1 ? parts.slice(0, -1).join(' ') : (parts[0] ?? '');
  const last = parts.length > 1 ? parts[parts.length - 1] : (parts[0] ?? '');
  const now = new Date();
  const hid = await insert('households', { householdName: `${last || 'Family'} Family`, address: '', city: '', postalCode: '', joinedDateUtc: now, status: 'Active' });
  const mid = await insert('members', { firstName: first, lastName: last, email: u.email, phone: u.phoneNumber ?? '', dateOfBirth: null, roleInHousehold: 'HeadOfHousehold', joinedDateUtc: now, status: 'Active', householdId: hid });
  await exec('UPDATE users SET memberId = ? WHERE id = ?', [mid, u.id]);
  res.status(201).json({ householdId: hid, memberId: mid });
}));

// Full donation ledger for bookkeeping/export
adminRouter.get('/donations', h(async (req, res) => {
  const where: string[] = []; const p: any[] = [];
  if (req.query.from) { where.push('d.createdAtUtc >= ?'); p.push(new Date(String(req.query.from))); }
  if (req.query.to) { where.push('d.createdAtUtc <= ?'); p.push(new Date(String(req.query.to))); }
  const rows = await query(
    `SELECT d.id, d.amount, d.currency, d.status, d.createdAtUtc, f.name AS fundName,
            CASE WHEN d.isAnonymous=1 THEN 'Anonymous' ELSE d.donorName END AS donorName,
            d.isAnonymous, d.receiptUrl
       FROM donations d JOIN funds f ON f.id = d.fundId
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY d.createdAtUtc DESC`, p);
  res.json(rows);
}));

adminRouter.get('/users', h(async (_req, res) => {
  const users = await query('SELECT id, email, fullName, isActive FROM users ORDER BY email');
  const roles = await query<{ userId: string; role: string }>('SELECT userId, role FROM user_roles ORDER BY role');
  res.json(users.map(u => ({ ...u, roles: roles.filter(r => r.userId === u.id).map(r => r.role) })));
}));

adminRouter.post('/users/:userId/assign-role', h(async (req, res) => {
  const role = matchEnum(req.body?.role, ROLES);
  if (!role || role !== req.body.role) { res.status(400).send('Role must be one of: Admin, Treasurer, Secretary, ProgramCoordinator, Member.'); return; }
  const user = await queryOne('SELECT id FROM users WHERE id = ?', [req.params.userId]);
  if (!user) { res.status(404).end(); return; }
  const has = await queryOne('SELECT 1 AS x FROM user_roles WHERE userId = ? AND role = ?', [req.params.userId, role]);
  if (!has) await insert('user_roles', { userId: req.params.userId, role });
  res.status(204).end();
}));

adminRouter.post('/users/:userId/remove-role', h(async (req, res) => {
  const user = await queryOne('SELECT id FROM users WHERE id = ?', [req.params.userId]);
  if (!user) { res.status(404).end(); return; }
  await exec('DELETE FROM user_roles WHERE userId = ? AND role = ?', [req.params.userId, String(req.body?.role ?? '')]);
  res.status(204).end();
}));
