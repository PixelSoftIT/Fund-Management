import { Router } from 'express';
import { insert, query, queryOne, withTx } from '../db';
import { authorize } from '../auth';
import { ENUMS, h, matchEnum, parseDateOnly } from '../util';

export const membersRouter = Router();
membersRouter.use(authorize());

membersRouter.get('/', authorize('Admin'), h(async (req, res) => {
  const search = String(req.query.search ?? '').trim();
  const where = search
    ? `WHERE LOWER(m.firstName) LIKE ? OR LOWER(m.lastName) LIKE ? OR LOWER(m.email) LIKE ?` : '';
  const like = `%${search.toLowerCase()}%`;
  res.json(await query(
    `SELECT m.id, m.firstName, m.lastName, m.email, m.phone, m.roleInHousehold, m.status, m.householdId, h.householdName
       FROM members m JOIN households h ON h.id = m.householdId ${where} ORDER BY m.id`,
    search ? [like, like, like] : []));
}));

membersRouter.post('/households', authorize('Admin'), h(async (req, res) => {
  const b = req.body ?? {};
  const members: any[] = Array.isArray(b.members) ? b.members : [];
  const participants: any[] = Array.isArray(b.programParticipants) ? b.programParticipants : [];
  for (const m of members) {
    if (!matchEnum(m.roleInHousehold, ENUMS.MemberRole)) {
      res.status(400).send('Member role must be one of: HeadOfHousehold, Spouse, Adult, Volunteer, ClergyOrLeader, BoardMember.'); return;
    }
  }
  const id = await withTx(async conn => {
    const now = new Date();
    const hid = await insert('households', {
      householdName: b.householdName ?? '', address: b.address ?? '', city: b.city ?? '', postalCode: b.postalCode ?? '',
      joinedDateUtc: now, status: 'Active',
    }, conn);
    for (const m of members)
      await insert('members', {
        firstName: m.firstName ?? '', lastName: m.lastName ?? '', email: m.email ?? '', phone: m.phone ?? '',
        dateOfBirth: parseDateOnly(m.dateOfBirth), roleInHousehold: matchEnum(m.roleInHousehold, ENUMS.MemberRole),
        joinedDateUtc: now, status: 'Active', householdId: hid,
      }, conn);
    for (const s of participants)
      await insert('program_participants', {
        firstName: s.firstName ?? '', lastName: s.lastName ?? '', dateOfBirth: parseDateOnly(s.dateOfBirth) ?? '1970-01-01',
        programGroup: s.programGroup ?? '', allergiesOrNotes: s.allergiesOrNotes ?? null,
        parentContactEmail: s.parentContactEmail ?? '', parentContactPhone: s.parentContactPhone ?? '',
        enrolledDateUtc: now, isActive: true, householdId: hid,
      }, conn);
    return hid;
  });
  res.status(201).location('/api/members').json({ id });
}));

membersRouter.get('/households', authorize('Admin'), h(async (_req, res) => {
  res.json(await query(
    `SELECT h.id, h.householdName, h.city, h.status,
            (SELECT COUNT(*) FROM members m WHERE m.householdId = h.id) AS memberCount,
            (SELECT COUNT(*) FROM program_participants p WHERE p.householdId = h.id) AS participantCount
       FROM households h ORDER BY h.id`));
}));

membersRouter.get('/me', h(async (req, res) => {
  const memberId = req.user!.memberId;
  if (memberId === null) { res.status(404).send('No member profile linked to this account yet. Contact the office.'); return; }
  const member: any = await queryOne('SELECT * FROM members WHERE id = ?', [memberId]);
  if (!member) { res.status(404).end(); return; }
  const household: any = await queryOne('SELECT id, householdName FROM households WHERE id = ?', [member.householdId]);
  const members = await query('SELECT id, firstName, lastName, roleInHousehold FROM members WHERE householdId = ? ORDER BY id', [member.householdId]);
  const participants = await query('SELECT id, firstName, lastName, programGroup FROM program_participants WHERE householdId = ? ORDER BY id', [member.householdId]);
  res.json({
    id: member.id, firstName: member.firstName, lastName: member.lastName, email: member.email, phone: member.phone,
    household: { id: household.id, householdName: household.householdName, members, programParticipants: participants },
  });
}));

membersRouter.get('/me/donations', h(async (req, res) => {
  const memberId = req.user!.memberId;
  if (memberId === null) { res.json([]); return; }
  res.json(await query(
    `SELECT d.id, d.amount, d.currency, d.status, d.createdAtUtc, f.name AS fundName, d.donorName, d.isAnonymous, d.receiptUrl
       FROM donations d JOIN funds f ON f.id = d.fundId WHERE d.memberId = ? ORDER BY d.createdAtUtc DESC`, [memberId]));
}));
