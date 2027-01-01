import { Router } from 'express';
import { exec, getPool, insert, query, queryOne, scalar, update, withTx } from '../db';
import { authorize } from '../auth';
import { audit } from '../services/audit';
import { checkEnrolment } from '../services/enrolmentRules';
import { findLifeMember } from '../services/lifeMembers';
import { numberForFamily, assignStudentCodes, findReturningCode } from '../services/membership';
import { emailSender } from '../services/email';
import { sendNotification, RecipientInput } from '../services/notifications';
import { pdfService, EnrolmentFormModel } from '../services/pdf';
import { getOrgSettings } from './settings';
import { blankToNull, dateOnly, ENUMS, h, htmlEscape, intParams, isBlank, matchEnum, parseDateOnly, toInt } from '../util';

// Sunday School enrolment forms: master data, print (blank or filled), email, notify, group sync.
export const enrolmentsRouter = Router();
intParams(enrolmentsRouter, 'id', 'programTermId');
enrolmentsRouter.use(authorize('Admin', 'ProgramCoordinator'));

const STATUSES = ['Draft', 'Submitted', 'Approved', 'Withdrawn'];
const RESIDENTIAL = ['Australian / NZ citizen', 'Permanent resident', 'Full fee-paying international student', 'Other'];
const STUDENT_STATUSES = ['Existing', 'New'];
const GENDERS = ['Male', 'Female'];
const SCHOOL_TYPES = ['Dhamma', 'Sinhala'];

const money = (n: number) => '$' + Number(n).toFixed(2);

function computeFees(fee: any | undefined, childCount: number) {
  if (!fee) return { membership: 0, activity: 0 };
  if (childCount <= 0) return { membership: fee.membershipFee, activity: 0 }; // an adult registering alone pays the membership fee only
  const activity = childCount === 1
    ? fee.activityFeePerChild
    : fee.activityFeeMultiChildTotal ?? fee.activityFeePerChild * childCount;
  return { membership: fee.membershipFee, activity };
}

export const feeFor = (termId: number) => queryOne('SELECT * FROM enrolment_fee_schedules WHERE programTermId = ?', [termId]);

export async function load(id: any) {
  const e: any = await queryOne(
    `SELECT e.*, t.name AS programTermName, t.startDate AS termStart FROM program_enrolments e
       LEFT JOIN program_terms t ON t.id = e.programTermId WHERE e.id = ?`, [id]);
  if (!e) return undefined;
  e.children = await query('SELECT * FROM program_enrolment_children WHERE programEnrolmentId = ? ORDER BY position', [id]);
  return e;
}

const CHILD_FIELDS = ['position', 'enrolDhammaSchool', 'enrolSinhalaSchool', 'studentStatus', 'givenNames', 'familyName', 'dateOfBirth',
  'gender', 'daySchoolName', 'yearLevel', 'residentialStatus', 'residentialStatusOther', 'sinhalaCurrentlyEnrolledElsewhere',
  'sinhalaCurrentSchool', 'sinhalaEverEnrolledElsewhere', 'sinhalaPreviousSchool', 'hasMedicalCondition', 'medicalCondition',
  'studentCode', 'medicalPlanAttached', 'medicalPlanNotes', 'childAddress', 'childSuburb', 'childPostcode', 'onMedication', 'medicationDetails', 'consentEvents', 'consentPhotos', 'dhammaSchoolClass', 'sinhalaSchoolClass'];

export function toDto(e: any, fee: any | undefined) {
  const { membership, activity } = computeFees(fee, e.children.length);
  const pick = (c: any) => Object.fromEntries(CHILD_FIELDS.map(f => [f, c[f]]));
  return {
    id: e.id, programTermId: e.programTermId, programTermName: e.programTermName ?? null, status: e.status,
    householdId: e.householdId, contactId: e.contactId,
    guardian1Name: e.guardian1Name, guardian1Phone: e.guardian1Phone, guardian1Email: e.guardian1Email,
    guardian2Name: e.guardian2Name, guardian2Phone: e.guardian2Phone, guardian2Email: e.guardian2Email,
    homeAddress: e.homeAddress, suburb: e.suburb, postcode: e.postcode,
    guardiansSameAddress: e.guardiansSameAddress !== 0 && e.guardiansSameAddress !== false,
    guardian2Address: e.guardian2Address, guardian2Suburb: e.guardian2Suburb, guardian2Postcode: e.guardian2Postcode,
    enrolmentType: e.children.length ? 'Family' : 'Individual',
    emergencyContactName: e.emergencyContactName, emergencyContactMobile: e.emergencyContactMobile,
    emergencyContactRelationship: e.emergencyContactRelationship,
    emergencyContact2Name: e.emergencyContact2Name, emergencyContact2Mobile: e.emergencyContact2Mobile,
    emergencyContact2Relationship: e.emergencyContact2Relationship, enrolledBy: e.enrolledBy,
    agreementAccepted: e.agreementAccepted, agreementName: e.agreementName, agreementDate: e.agreementDate,
    membershipNumber: e.membershipNumber, lifeMembershipNumber: e.lifeMembershipNumber, memberType: e.memberType, membershipFeePaid: e.membershipFeePaid, membershipFeePaidDate: e.membershipFeePaidDate,
    activityFeePaid: e.activityFeePaid, activityFeePaidDate: e.activityFeePaidDate, officeComment: e.officeComment,
    children: e.children.map(pick), createdAtUtc: e.createdAtUtc, membershipFeeDue: membership, activityFeeDue: activity,
  };
}

// Copies an enrolment into another program year as a Draft: same membership number and student codes,
// children marked Existing, agreement / fee payments / office comment / classes cleared for the new year.
export async function copyToTerm(src: any, termId: number, user: { id: string; fullName?: string | null }, enrolledBy?: string): Promise<number> {
  const dto: any = toDto(src, undefined);
  const body = {
    ...dto, programTermId: termId, status: 'Draft', agreementAccepted: false, agreementName: null, agreementDate: null,
    membershipFeePaid: false, membershipFeePaidDate: null, activityFeePaid: false, activityFeePaidDate: null,
    officeComment: null, enrolledBy: enrolledBy ?? user.fullName ?? null,
    children: dto.children.map((c: any) => ({ ...c, studentStatus: 'Existing', dhammaSchoolClass: null, sinhalaSchoolClass: null })),
  };
  return withTx(async conn => {
    const eid = await insert('program_enrolments', { ...enrolmentData(body), membershipNumber: src.membershipNumber ?? await numberForFamily(conn, { householdId: toInt(body.householdId), email: blankToNull(body.guardian1Email) }), createdAtUtc: new Date(), createdByUserId: user.id }, conn);
    const codes = await assignStudentCodes(conn, src.children, body.children.map((c: any) => ({ ...c, dateOfBirth: parseDateOnly(c.dateOfBirth) })), { programTermId: termId });
    for (let i = 0; i < body.children.length; i++) await insert('program_enrolment_children', childData(body.children[i], i + 1, eid, codes[i]), conn);
    return eid;
  });
}

export function validate(r: any): string | null {
  if (isBlank(r.guardian1Name)) return 'Guardian 1 full name is required.';
  if (!STATUSES.includes(r.status)) return 'Invalid status.';
  const kids: any[] = Array.isArray(r.children) ? r.children : [];
  if (kids.length > 4) return 'A form covers at most four children.';
  const today = dateOnly();
  for (let i = 0; i < kids.length; i++) {
    const c = kids[i], label = `Child ${i + 1}`;
    if (isBlank(c.givenNames) || isBlank(c.familyName)) return `${label}: given name(s) and family name are required.`;
    if (!isBlank(c.gender) && !GENDERS.includes(c.gender)) return `${label}: gender must be Male or Female.`;
    if (!isBlank(c.studentStatus) && !STUDENT_STATUSES.includes(c.studentStatus)) return `${label}: student status must be Existing or New.`;
    if (!isBlank(c.residentialStatus) && !RESIDENTIAL.includes(c.residentialStatus)) return `${label}: invalid residential status.`;
    const dob = parseDateOnly(c.dateOfBirth);
    if (dob && dob > today) return `${label}: date of birth cannot be in the future.`;
  }
  return checkEnrolment(r, today);
}

const bool = (v: any) => v === true;
const nbool = (v: any) => (v === true ? true : v === false ? false : null);

export function enrolmentData(r: any) {
  const paidM = bool(r.membershipFeePaid), paidA = bool(r.activityFeePaid);
  return {
    programTermId: toInt(r.programTermId), status: r.status, householdId: toInt(r.householdId), contactId: toInt(r.contactId),
    guardian1Name: String(r.guardian1Name).trim(), guardian1Phone: blankToNull(r.guardian1Phone), guardian1Email: blankToNull(r.guardian1Email),
    guardian2Name: blankToNull(r.guardian2Name), guardian2Phone: blankToNull(r.guardian2Phone), guardian2Email: blankToNull(r.guardian2Email),
    homeAddress: blankToNull(r.homeAddress), suburb: blankToNull(r.suburb), postcode: blankToNull(r.postcode),
    // Guardian 2 may live at a different address. When the same address is ticked their own address is not kept.
    guardiansSameAddress: r.guardiansSameAddress === false ? false : true,
    guardian2Address: r.guardiansSameAddress === false ? blankToNull(r.guardian2Address) : null,
    guardian2Suburb: r.guardiansSameAddress === false ? blankToNull(r.guardian2Suburb) : null,
    guardian2Postcode: r.guardiansSameAddress === false ? blankToNull(r.guardian2Postcode) : null,
    emergencyContactName: blankToNull(r.emergencyContactName), emergencyContactMobile: blankToNull(r.emergencyContactMobile),
    emergencyContactRelationship: blankToNull(r.emergencyContactRelationship),
    emergencyContact2Name: blankToNull(r.emergencyContact2Name), emergencyContact2Mobile: blankToNull(r.emergencyContact2Mobile),
    emergencyContact2Relationship: blankToNull(r.emergencyContact2Relationship), enrolledBy: blankToNull(r.enrolledBy),
    agreementAccepted: bool(r.agreementAccepted), agreementName: blankToNull(r.agreementName), agreementDate: parseDateOnly(r.agreementDate),
    membershipFeePaid: paidM, membershipFeePaidDate: paidM ? parseDateOnly(r.membershipFeePaidDate) : null,
    activityFeePaid: paidA, activityFeePaidDate: paidA ? parseDateOnly(r.activityFeePaidDate) : null,
    officeComment: blankToNull(r.officeComment),
    lifeMembershipNumber: blankToNull(r.lifeMembershipNumber),
    // Life member (has an old number), Member (linked to a temple household or marked so by staff) or Non-member.
    memberType: blankToNull(r.lifeMembershipNumber) ? 'Life member' : (r.memberType === 'Member' || toInt(r.householdId) ? 'Member' : 'Non-member'),
  };
}

export function childData(c: any, position: number, enrolmentId: number, studentCode: string | null = null) {
  const sinhala = bool(c.enrolSinhalaSchool);
  return {
    programEnrolmentId: enrolmentId, position, studentCode,
    enrolDhammaSchool: bool(c.enrolDhammaSchool), enrolSinhalaSchool: sinhala,
    studentStatus: blankToNull(c.studentStatus), givenNames: String(c.givenNames).trim(), familyName: String(c.familyName).trim(),
    dateOfBirth: parseDateOnly(c.dateOfBirth), gender: blankToNull(c.gender), daySchoolName: blankToNull(c.daySchoolName),
    yearLevel: blankToNull(c.yearLevel), residentialStatus: blankToNull(c.residentialStatus),
    residentialStatusOther: c.residentialStatus === 'Other' ? blankToNull(c.residentialStatusOther) : null,
    sinhalaCurrentlyEnrolledElsewhere: sinhala ? nbool(c.sinhalaCurrentlyEnrolledElsewhere) : null,
    sinhalaCurrentSchool: sinhala && c.sinhalaCurrentlyEnrolledElsewhere === true ? blankToNull(c.sinhalaCurrentSchool) : null,
    sinhalaEverEnrolledElsewhere: sinhala ? nbool(c.sinhalaEverEnrolledElsewhere) : null,
    sinhalaPreviousSchool: sinhala && c.sinhalaEverEnrolledElsewhere === true ? blankToNull(c.sinhalaPreviousSchool) : null,
    hasMedicalCondition: bool(c.hasMedicalCondition), medicalCondition: bool(c.hasMedicalCondition) ? blankToNull(c.medicalCondition) : null,
    medicalPlanAttached: bool(c.hasMedicalCondition) && bool(c.medicalPlanAttached),
    medicalPlanNotes: bool(c.hasMedicalCondition) ? blankToNull(c.medicalPlanNotes) : null,
    childAddress: blankToNull(c.childAddress), childSuburb: blankToNull(c.childSuburb), childPostcode: blankToNull(c.childPostcode),
    onMedication: bool(c.onMedication), medicationDetails: bool(c.onMedication) ? blankToNull(c.medicationDetails) : null,
    consentEvents: bool(c.consentEvents), consentPhotos: bool(c.consentPhotos),
    dhammaSchoolClass: blankToNull(c.dhammaSchoolClass), sinhalaSchoolClass: blankToNull(c.sinhalaSchoolClass),
  };
}

// ---------- PDF model ----------
async function buildPdfModel(e: any | null, term: any | null): Promise<EnrolmentFormModel> {
  const org: any = await getOrgSettings();
  const programLabel = org.programsLabel || 'Programs';
  const fee: any = term ? await feeFor(term.id) : undefined;
  const model: EnrolmentFormModel = {
    orgName: org.name, programLabel, termName: term?.name ?? '',
    year: term ? parseInt(String(term.startDate).slice(0, 4), 10) : new Date().getUTCFullYear(),
    isBlank: e === null, childCount: 0,
    membershipFeeLabel: fee ? `Membership Fee (${money(fee.membershipFee)})` : 'Membership Fee',
    activityFeeLabel: `${programLabel} Activity Fee`,
    activityFeeNote: !fee ? null : fee.activityFeeMultiChildTotal !== null && fee.activityFeeMultiChildTotal !== undefined
      ? `${money(fee.activityFeePerChild)} per child, ${money(fee.activityFeeMultiChildTotal)} for 2 or more children`
      : `${money(fee.activityFeePerChild)} per child`,
    children: [],
  };
  if (!e) return model;
  Object.assign(model, {
    childCount: e.children.length,
    guardian1Name: e.guardian1Name, guardian1Phone: e.guardian1Phone, guardian1Email: e.guardian1Email,
    guardian2Name: e.guardian2Name, guardian2Phone: e.guardian2Phone, guardian2Email: e.guardian2Email,
    homeAddress: e.homeAddress, suburb: e.suburb, postcode: e.postcode,
    guardiansSameAddress: e.guardiansSameAddress !== 0 && e.guardiansSameAddress !== false,
    guardian2Address: e.guardian2Address, guardian2Suburb: e.guardian2Suburb, guardian2Postcode: e.guardian2Postcode,
    emergencyContactName: e.emergencyContactName, emergencyContactMobile: e.emergencyContactMobile,
    emergencyContactRelationship: e.emergencyContactRelationship,
    emergencyContact2Name: e.emergencyContact2Name, emergencyContact2Mobile: e.emergencyContact2Mobile,
    emergencyContact2Relationship: e.emergencyContact2Relationship, enrolledBy: e.enrolledBy,
    agreementName: e.agreementName, agreementDate: e.agreementDate,
    membershipNumber: e.membershipNumber, lifeMembershipNumber: e.lifeMembershipNumber, memberType: e.memberType, membershipFeePaid: e.membershipFeePaid, membershipFeePaidDate: e.membershipFeePaidDate,
    activityFeePaid: e.activityFeePaid, activityFeePaidDate: e.activityFeePaidDate, officeComment: e.officeComment,
    children: e.children,
  });
  return model;
}

// ---------- list / get ----------
enrolmentsRouter.get('/', h(async (req, res) => {
  const where: string[] = []; const p: any[] = [];
  const termId = toInt(req.query.programTermId);
  if (termId !== null) { where.push('e.programTermId = ?'); p.push(termId); }
  if (!isBlank(req.query.status)) { where.push('e.status = ?'); p.push(String(req.query.status)); }
  const search = String(req.query.search ?? '').trim().toLowerCase();
  if (search) {
    const like = `%${search}%`;
    where.push(`(LOWER(e.guardian1Name) LIKE ? OR LOWER(COALESCE(e.guardian1Email,'')) LIKE ?
      OR EXISTS (SELECT 1 FROM program_enrolment_children c WHERE c.programEnrolmentId = e.id
                 AND (LOWER(c.givenNames) LIKE ? OR LOWER(c.familyName) LIKE ?)))`);
    p.push(like, like, like, like);
  }
  const rows = await query(
    `SELECT e.*, t.name AS programTermName FROM program_enrolments e LEFT JOIN program_terms t ON t.id = e.programTermId
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY e.createdAtUtc DESC, e.id DESC`, p);
  const kids = rows.length ? await query('SELECT * FROM program_enrolment_children WHERE programEnrolmentId IN (?) ORDER BY position', [rows.map(r => r.id)]) : [];
  const fees = await query('SELECT * FROM enrolment_fee_schedules');
  res.json(rows.map(e => {
    const mine = kids.filter(k => k.programEnrolmentId === e.id);
    const { membership, activity } = computeFees(fees.find(f => f.programTermId === e.programTermId), mine.length);
    return {
      id: e.id, programTermId: e.programTermId, programTermName: e.programTermName ?? '', status: e.status,
      guardian1Name: e.guardian1Name, guardian1Email: e.guardian1Email, guardian1Phone: e.guardian1Phone,
      childNames: mine.map(c => `${c.givenNames} ${c.familyName}`).join(', '), childCount: mine.length,
      membershipNumber: e.membershipNumber, lifeMembershipNumber: e.lifeMembershipNumber, memberType: e.memberType, membershipFeePaid: e.membershipFeePaid, activityFeePaid: e.activityFeePaid,
      membershipFeeDue: membership, activityFeeDue: activity, createdAtUtc: e.createdAtUtc,
    };
  }));
}));

// These fixed paths are registered before '/:id' so they are never mistaken for an id.
enrolmentsRouter.get('/blank-form.pdf', h(async (req, res) => {
  const termId = toInt(req.query.programTermId);
  let term: any = termId !== null ? await queryOne('SELECT * FROM program_terms WHERE id = ?', [termId]) : undefined;
  term ??= await queryOne('SELECT * FROM program_terms WHERE isActive = 1 ORDER BY startDate DESC LIMIT 1');
  const pdf = await pdfService.generateEnrolmentFormPdf(await buildPdfModel(null, term ?? null));
  res.contentType('application/pdf').attachment('enrolment-form-blank.pdf').send(pdf);
}));

enrolmentsRouter.get('/classes', h(async (_req, res) => {
  res.json(await query('SELECT id, name, schoolType, sortOrder, isActive FROM program_classes WHERE isActive = 1 ORDER BY schoolType, sortOrder, name'));
}));

enrolmentsRouter.post('/classes', h(async (req, res) => {
  const b = req.body ?? {};
  if (isBlank(b.name)) { res.status(400).send('Class name is required.'); return; }
  if (!SCHOOL_TYPES.includes(b.schoolType)) { res.status(400).send('School must be Dhamma or Sinhala.'); return; }
  const sortOrder = toInt(b.sortOrder) ?? 0;
  const id = await insert('program_classes', { name: String(b.name).trim(), schoolType: b.schoolType, sortOrder, isActive: true });
  res.json({ id, name: String(b.name).trim(), schoolType: b.schoolType, sortOrder, isActive: true });
}));

enrolmentsRouter.delete('/classes/:id', h(async (req, res) => {
  if (!(await scalar('SELECT id FROM program_classes WHERE id = ?', [req.params.id]))) { res.status(404).end(); return; }
  await update('program_classes', req.params.id, { isActive: false });
  res.status(204).end();
}));

enrolmentsRouter.get('/fees/:programTermId', h(async (req, res) => {
  const termId = Number(req.params.programTermId);
  const fee: any = await feeFor(termId);
  res.json({ programTermId: termId, membershipFee: fee?.membershipFee ?? 0, activityFeePerChild: fee?.activityFeePerChild ?? 0,
    activityFeeMultiChildTotal: fee?.activityFeeMultiChildTotal ?? null });
}));

enrolmentsRouter.put('/fees/:programTermId', h(async (req, res) => {
  const termId = Number(req.params.programTermId);
  if (!(await scalar('SELECT id FROM program_terms WHERE id = ?', [termId]))) { res.status(404).end(); return; }
  const b = req.body ?? {};
  const membershipFee = Number(b.membershipFee), perChild = Number(b.activityFeePerChild);
  const multi = b.activityFeeMultiChildTotal === null || b.activityFeeMultiChildTotal === undefined || b.activityFeeMultiChildTotal === ''
    ? null : Number(b.activityFeeMultiChildTotal);
  if (membershipFee < 0 || perChild < 0 || (multi !== null && multi < 0)) { res.status(400).send('Fees cannot be negative.'); return; }
  const data = { membershipFee, activityFeePerChild: perChild, activityFeeMultiChildTotal: multi };
  const existing: any = await feeFor(termId);
  if (existing) await update('enrolment_fee_schedules', existing.id, data);
  else await insert('enrolment_fee_schedules', { programTermId: termId, ...data });
  res.json({ programTermId: termId, ...data });
}));

// ---------- life members (uploaded from the old membership database) ----------
enrolmentsRouter.get('/life-members', h(async (req, res) => {
  const q = String(req.query.search ?? '').trim();
  const total = Number(await scalar('SELECT COUNT(*) FROM life_members', []));
  const like = `%${q}%`;
  const rows = q
    ? await query('SELECT id, lifeMemberNumber, fullName, email, phone FROM life_members WHERE lifeMemberNumber LIKE ? OR fullName LIKE ? OR email LIKE ? ORDER BY lifeMemberNumber LIMIT 50', [like, like, like])
    : await query('SELECT id, lifeMemberNumber, fullName, email, phone FROM life_members ORDER BY lifeMemberNumber LIMIT 20', []);
  res.json({ total, rows });
}));

enrolmentsRouter.get('/life-members/lookup', h(async (req, res) => {
  const hit = await findLifeMember({ number: String(req.query.number ?? ''), emails: [String(req.query.email ?? ''), String(req.query.email2 ?? '')] });
  res.json(hit ? { found: true, lifeMemberNumber: hit.lifeMemberNumber, fullName: hit.fullName } : { found: false });
}));

enrolmentsRouter.post('/life-members/import', authorize('Admin'), h(async (req, res) => {
  const rows: any[] = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (!rows.length) { res.status(400).send('The file has no rows to import.'); return; }
  if (rows.length > 20000) { res.status(400).send('Import at most 20,000 life members at a time.'); return; }
  const clean: any[] = []; const seen = new Set<string>(); let skipped = 0;
  for (const r of rows) {
    const num = String(r?.number ?? '').trim().slice(0, 100);
    if (!num || seen.has(num)) { skipped++; continue; }
    seen.add(num);
    const email = String(r?.email ?? '').trim().toLowerCase().slice(0, 255);
    clean.push([num, blankToNull(String(r?.name ?? '').trim().slice(0, 255)), email || null, blankToNull(String(r?.phone ?? '').trim().slice(0, 64)), blankToNull(String(r?.address ?? '').trim().slice(0, 500))]);
  }
  if (!clean.length) { res.status(400).send('No row had a life member number. The first row must name the columns: number, name, email, phone, address.'); return; }
  const before = Number(await scalar('SELECT COUNT(*) FROM life_members', []));
  await withTx(async conn => {
    for (let i = 0; i < clean.length; i += 500) {
      const chunk = clean.slice(i, i + 500);
      await exec(`INSERT INTO life_members (lifeMemberNumber, fullName, email, phone, address, createdAtUtc) VALUES ${chunk.map(() => '(?,?,?,?,?,UTC_TIMESTAMP(3))').join(',')}
        ON DUPLICATE KEY UPDATE fullName = VALUES(fullName), email = VALUES(email), phone = VALUES(phone), address = VALUES(address)`, chunk.flat(), conn);
    }
  });
  const total = Number(await scalar('SELECT COUNT(*) FROM life_members', []));
  await audit(req, 'LifeMembers.Import', 'LifeMember', 0, `${clean.length} rows, ${total - before} added`);
  res.json({ imported: clean.length, added: total - before, updated: clean.length - (total - before), skipped, total });
}));

enrolmentsRouter.post('/sync-notification-group', h(async (req, res) => {
  const term: any = await queryOne('SELECT * FROM program_terms WHERE id = ?', [toInt(req.body?.programTermId)]);
  if (!term) { res.status(400).send('Choose a valid program year.'); return; }
  const org: any = await getOrgSettings();
  const groupName = `${org.programsLabel || 'Program'} families - ${term.name}`;
  const enrolments = await query(`SELECT * FROM program_enrolments WHERE programTermId = ? AND status <> 'Withdrawn' ORDER BY id`, [term.id]);

  const groupId = await withTx(async conn => {
    let g: any = await queryOne('SELECT * FROM notification_groups WHERE name = ?', [groupName], conn);
    let gid: number;
    if (!g) gid = await insert('notification_groups', {
      name: groupName, description: `Parents and guardians enrolled for ${term.name}. Refreshed from enrolment forms.`, createdAtUtc: new Date() }, conn);
    else { gid = g.id; await exec('DELETE FROM notification_group_recipients WHERE notificationGroupId = ?', [gid], conn); }
    const seen = new Set<string>();
    let count = 0;
    for (const r of enrolments.flatMap(guardianRecipients)) {
      const key = (r.email ?? '').toLowerCase() + '|' + (r.phone ?? '');
      if (seen.has(key)) continue;
      seen.add(key);
      await insert('notification_group_recipients', { notificationGroupId: gid, displayName: r.name, email: r.email ?? null, phone: r.phone ?? null }, conn);
      count++;
    }
    return { gid, count };
  });
  await audit(req, 'Enrolment.SyncGroup', 'ProgramEnrolment', term.id, `Group=${groupName}, Recipients=${groupId.count}`);
  res.json({ groupId: groupId.gid, groupName, recipientCount: groupId.count });
}));

function guardianRecipients(e: any): RecipientInput[] {
  const list: RecipientInput[] = [];
  if (!isBlank(e.guardian1Email) || !isBlank(e.guardian1Phone))
    list.push({ name: e.guardian1Name, email: e.guardian1Email, phone: e.guardian1Phone });
  if (!isBlank(e.guardian2Name) && (!isBlank(e.guardian2Email) || !isBlank(e.guardian2Phone)))
    list.push({ name: e.guardian2Name, email: e.guardian2Email, phone: e.guardian2Phone });
  return list;
}


// ---------- keep households, members and finance in step with an enrolment form ----------
const nameParts = (full: string | null | undefined) => {
  const parts = String(full ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { first: '', last: '' };
  if (parts.length === 1) return { first: parts[0], last: parts[0] };
  return { first: parts.slice(0, -1).join(' '), last: parts[parts.length - 1] };
};

// Makes sure the family has a household with its members and children, and that the parent's login is linked to it.
// Never blocks saving the form: a problem here is logged and the form still saves.
export async function syncHousehold(enrolmentId: number): Promise<void> {
  try {
    const e: any = await queryOne('SELECT * FROM program_enrolments WHERE id = ?', [enrolmentId]);
    if (!e) return;
    const emails = [e.guardian1Email, e.guardian2Email].map(x => String(x ?? '').trim().toLowerCase()).filter(Boolean);
    let hid: number | null = e.householdId ?? null;
    if (!hid && emails.length) {
      const m: any = await queryOne(`SELECT householdId FROM members WHERE LOWER(email) IN (${emails.map(() => '?').join(',')}) ORDER BY id LIMIT 1`, emails);
      hid = m?.householdId ?? null;
    }
    const now = new Date();
    if (!hid) {
      const g1 = nameParts(e.guardian1Name);
      hid = await insert('households', {
        householdName: `${g1.last || 'Family'} Family`, address: e.homeAddress ?? '', city: e.suburb ?? '', postalCode: e.postcode ?? '',
        joinedDateUtc: now, status: 'Active',
      });
    }
    const ensureMember = async (full: string | null, email: string | null, phone: string | null, role: string): Promise<number | null> => {
      if (isBlank(full)) return null;
      const em = String(email ?? '').trim().toLowerCase();
      let m: any = em ? await queryOne('SELECT id FROM members WHERE householdId = ? AND LOWER(email) = ?', [hid, em]) : null;
      if (!m) {
        const n = nameParts(full);
        m = await queryOne('SELECT id FROM members WHERE householdId = ? AND LOWER(firstName) = ? AND LOWER(lastName) = ?', [hid, n.first.toLowerCase(), n.last.toLowerCase()]);
        if (!m) return await insert('members', { firstName: n.first, lastName: n.last, email: email ?? '', phone: phone ?? '', dateOfBirth: null, roleInHousehold: role, joinedDateUtc: now, status: 'Active', householdId: hid });
      }
      return m.id;
    };
    const m1 = await ensureMember(e.guardian1Name, e.guardian1Email, e.guardian1Phone, 'HeadOfHousehold');
    const m2 = await ensureMember(e.guardian2Name, e.guardian2Email, e.guardian2Phone, 'Spouse');
    const kids: any[] = await query('SELECT * FROM program_enrolment_children WHERE programEnrolmentId = ? ORDER BY position', [enrolmentId]);
    for (const c of kids) {
      const dob = c.dateOfBirth ? String(c.dateOfBirth).slice(0, 10) : '1970-01-01';
      const exists = await scalar('SELECT id FROM program_participants WHERE householdId = ? AND LOWER(firstName) = ? AND LOWER(lastName) = ?', [hid, String(c.givenNames ?? '').toLowerCase(), String(c.familyName ?? '').toLowerCase()]);
      if (!exists) await insert('program_participants', {
        firstName: c.givenNames ?? '', lastName: c.familyName ?? '', dateOfBirth: dob, programGroup: c.dhammaSchoolClass || 'Daham Pasala',
        allergiesOrNotes: c.medicalCondition ?? null, parentContactEmail: e.guardian1Email ?? '', parentContactPhone: e.guardian1Phone ?? '',
        enrolledDateUtc: now, isActive: true, householdId: hid,
      });
    }
    const memberType = e.memberType === 'Non-member' && e.status === 'Approved' ? 'Member' : e.memberType;
    await update('program_enrolments', enrolmentId, { householdId: hid, memberType });
    // Link the logins (the person who created the form and each guardian's own login) to their member record.
    if (e.createdByUserId && m1) await exec('UPDATE users SET memberId = ? WHERE id = ? AND memberId IS NULL AND NOT EXISTS (SELECT 1 FROM user_roles ur WHERE ur.userId = users.id AND ur.role IN (\'Admin\',\'Treasurer\',\'Secretary\',\'ProgramCoordinator\'))', [m1, e.createdByUserId]);
    if (m1 && !isBlank(e.guardian1Email)) await exec('UPDATE users SET memberId = ? WHERE LOWER(email) = ? AND memberId IS NULL', [m1, String(e.guardian1Email).trim().toLowerCase()]);
    if (m2 && !isBlank(e.guardian2Email)) await exec('UPDATE users SET memberId = ? WHERE LOWER(email) = ? AND memberId IS NULL', [m2, String(e.guardian2Email).trim().toLowerCase()]);
  } catch (err: any) {
    console.error('syncHousehold failed for enrolment', enrolmentId, err?.message ?? err);
  }
}

// Records paid fees as income (so Finance shows what was collected), and removes the entry if a fee is un-ticked.
export async function syncFeeIncome(enrolmentId: number, userId: string, method: string = 'Cash'): Promise<void> {
  try {
    const e: any = await queryOne('SELECT e.*, t.name AS termName FROM program_enrolments e LEFT JOIN program_terms t ON t.id = e.programTermId WHERE e.id = ?', [enrolmentId]);
    if (!e) return;
    const fee: any = await queryOne('SELECT * FROM enrolment_fee_schedules WHERE programTermId = ?', [e.programTermId]);
    const count: number = (await scalar<number>('SELECT COUNT(*) FROM program_enrolment_children WHERE programEnrolmentId = ?', [enrolmentId])) ?? 0;
    const { membership, activity } = computeFees(fee, count);
    const kinds: [string, any, any, number, string][] = [
      ['membership', e.membershipFeePaid, e.membershipFeePaidDate, membership, 'membershipIncomeId'],
      ['activity', e.activityFeePaid, e.activityFeePaidDate, activity, 'activityIncomeId'],
    ];
    for (const [kind, paid, paidDate, amount, col] of kinds) {
      const existing = e[col] as number | null;
      if (paid && !existing && amount > 0) {
        const id = await insert('income_entries', {
          source: `${e.termName ?? 'Enrolment'} ${kind} fee - ${e.membershipNumber ?? ''} ${e.guardian1Name ?? ''}`.replace(/\s+/g, ' ').trim(),
          description: `Enrolment form ${e.membershipNumber ?? enrolmentId}`, amount, incomeDate: parseDateOnly(paidDate) ?? dateOnly(), method,
          projectId: null, fundId: null, recordedByUserId: userId, createdAtUtc: new Date(),
        });
        await update('program_enrolments', enrolmentId, { [col]: id });
      } else if (!paid && existing) {
        await exec('DELETE FROM income_entries WHERE id = ?', [existing]);
        await update('program_enrolments', enrolmentId, { [col]: null });
      }
    }
  } catch (err: any) {
    console.error('syncFeeIncome failed for enrolment', enrolmentId, err?.message ?? err);
  }
}

// ---------- create / update / delete ----------
enrolmentsRouter.post('/', h(async (req, res) => {
  const r = req.body ?? {};
  const err = validate(r);
  if (err) { res.status(400).send(err); return; }
  if (!(await scalar('SELECT id FROM program_terms WHERE id = ?', [toInt(r.programTermId)]))) { res.status(400).send('Choose a valid program year.'); return; }
  const id = await withTx(async conn => {
    const membershipNumber = await numberForFamily(conn, { householdId: toInt(r.householdId), email: blankToNull(r.guardian1Email) });
    if (!blankToNull(r.lifeMembershipNumber)) { const lm = await findLifeMember({ emails: [r.guardian1Email, r.guardian2Email] }); if (lm) r.lifeMembershipNumber = lm.lifeMemberNumber; }
    const eid = await insert('program_enrolments', { ...enrolmentData(r), membershipNumber, enrolledBy: blankToNull(r.enrolledBy) ?? req.user!.fullName ?? null, createdAtUtc: new Date(), createdByUserId: req.user!.id }, conn);
    const codes = await assignStudentCodes(conn, [], r.children.map((c: any) => ({ ...c, dateOfBirth: parseDateOnly(c.dateOfBirth) })), { programTermId: toInt(r.programTermId)! });
    for (let i = 0; i < r.children.length; i++) await insert('program_enrolment_children', childData(r.children[i], i + 1, eid, codes[i]), conn);
    return eid;
  });
  await syncHousehold(id); await syncFeeIncome(id, req.user!.id);
  const saved = await load(id);
  await audit(req, 'Enrolment.Create', 'ProgramEnrolment', id, `Family=${saved.guardian1Name}, Children=${saved.children.length}`);
  res.json(toDto(saved, await feeFor(saved.programTermId)));
}));

// Poster with a QR code that opens the parent enrolment page.
enrolmentsRouter.get('/qr-poster.pdf', h(async (req, res) => {
  const url = String(req.query.url ?? '').trim();
  if (!/^https?:\/\/[^\s]+$/i.test(url) || url.length > 300) { res.status(400).send('Give the web address the QR code should open (starting with https://).'); return; }
  const org: any = await getOrgSettings();
  const pdf = await pdfService.generateQrPosterPdf({ orgName: org.name, programLabel: org.programsLabel || 'Program', url });
  res.contentType('application/pdf').attachment('enrolment-qr-poster.pdf').send(pdf);
}));

// Is this child already known from an earlier year? Matched by name and date of birth.
enrolmentsRouter.get('/returning', h(async (req, res) => {
  const q = req.query as Record<string, string>;
  const termId = toInt(q.programTermId);
  const dob = parseDateOnly(q.dateOfBirth);
  if (!termId || !dob) { res.json({ found: false }); return; }
  const hit = await findReturningCode(getPool(), { givenNames: q.givenNames, familyName: q.familyName, dateOfBirth: dob }, termId, toInt(q.enrolmentId));
  res.json(hit ? { found: true, ...hit } : { found: false });
}));

// Copies a family and its children into another program year: same membership number, same student codes.
enrolmentsRouter.post('/:id/renew', h(async (req, res) => {
  const src = await load(req.params.id);
  if (!src) { res.status(404).end(); return; }
  const termId = toInt(req.body?.programTermId);
  if (!termId || !(await scalar('SELECT id FROM program_terms WHERE id = ?', [termId]))) { res.status(400).send('Choose a valid program year.'); return; }
  if (termId === src.programTermId) { res.status(400).send('Choose a different program year from the one being renewed.'); return; }
  const dup: any = src.membershipNumber ? await queryOne('SELECT id FROM program_enrolments WHERE programTermId = ? AND membershipNumber = ? LIMIT 1', [termId, src.membershipNumber]) : null;
  if (dup) { res.status(409).json({ message: 'This family is already enrolled for that year.', existingId: dup.id }); return; }
  const id = await copyToTerm(src, termId, req.user!);
  const saved = await load(id);
  await audit(req, 'Enrolment.Renew', 'ProgramEnrolment', id, `From=${src.id}, Family=${saved.guardian1Name}, Children=${saved.children.length}`);
  res.json(toDto(saved, await feeFor(saved.programTermId)));
}));

enrolmentsRouter.get('/:id', h(async (req, res) => {
  const e = await load(req.params.id);
  if (!e) { res.status(404).end(); return; }
  res.json(toDto(e, await feeFor(e.programTermId)));
}));

enrolmentsRouter.put('/:id', h(async (req, res) => {
  const id = Number(req.params.id);
  if (!(await scalar('SELECT id FROM program_enrolments WHERE id = ?', [id]))) { res.status(404).end(); return; }
  const r = req.body ?? {};
  const err = validate(r);
  if (err) { res.status(400).send(err); return; }
  if (!(await scalar('SELECT id FROM program_terms WHERE id = ?', [toInt(r.programTermId)]))) { res.status(400).send('Choose a valid program year.'); return; }
  const prior: any = await queryOne('SELECT enrolledBy, membershipNumber FROM program_enrolments WHERE id = ?', [id]);
  await withTx(async conn => {
    const membershipNumber = prior?.membershipNumber ?? await numberForFamily(conn, { householdId: toInt(r.householdId), email: blankToNull(r.guardian1Email), excludeId: id });
    await update('program_enrolments', id, { ...enrolmentData(r), membershipNumber, enrolledBy: blankToNull(r.enrolledBy) ?? prior?.enrolledBy ?? null, updatedAtUtc: new Date() }, conn);
    const prevKids = await query('SELECT * FROM program_enrolment_children WHERE programEnrolmentId = ?', [id], conn);
    const codes = await assignStudentCodes(conn, prevKids, r.children.map((c: any) => ({ ...c, dateOfBirth: parseDateOnly(c.dateOfBirth) })), { programTermId: toInt(r.programTermId)!, enrolmentId: id });
    await exec('DELETE FROM program_enrolment_children WHERE programEnrolmentId = ?', [id], conn);
    for (let i = 0; i < r.children.length; i++) await insert('program_enrolment_children', childData(r.children[i], i + 1, id, codes[i]), conn);
  });
  await syncHousehold(id); await syncFeeIncome(id, req.user!.id);
  const saved = await load(id);
  await audit(req, 'Enrolment.Update', 'ProgramEnrolment', id, `Family=${saved.guardian1Name}, Status=${saved.status}`);
  res.json(toDto(saved, await feeFor(saved.programTermId)));
}));

enrolmentsRouter.delete('/:id', authorize('Admin'), h(async (req, res) => {
  const e: any = await queryOne('SELECT * FROM program_enrolments WHERE id = ?', [req.params.id]);
  if (!e) { res.status(404).end(); return; }
  await exec('DELETE FROM income_entries WHERE id IN (?, ?)', [e.membershipIncomeId ?? 0, e.activityIncomeId ?? 0]);
  await exec('DELETE FROM program_enrolment_children WHERE programEnrolmentId = ?', [e.id]);
  await exec('DELETE FROM program_enrolments WHERE id = ?', [e.id]);
  await audit(req, 'Enrolment.Delete', 'ProgramEnrolment', e.id, `Family=${e.guardian1Name}`);
  res.status(204).end();
}));

// ---------- print / email / notify ----------
enrolmentsRouter.get('/:id/pdf', h(async (req, res) => {
  const e = await load(req.params.id);
  if (!e) { res.status(404).end(); return; }
  const term = await queryOne('SELECT * FROM program_terms WHERE id = ?', [e.programTermId]);
  const pdf = await pdfService.generateEnrolmentFormPdf(await buildPdfModel(e, term ?? null));
  res.contentType('application/pdf').attachment(`enrolment-form-${e.id}.pdf`).send(pdf);
}));

enrolmentsRouter.post('/:id/email', h(async (req, res) => {
  const e = await load(req.params.id);
  if (!e) { res.status(404).end(); return; }
  const to = blankToNull(req.body?.toEmail) ?? e.guardian1Email ?? e.guardian2Email;
  if (isBlank(to)) { res.status(400).send('No email address on file for this family. Enter one to send to.'); return; }
  const term = await queryOne('SELECT * FROM program_terms WHERE id = ?', [e.programTermId]);
  const model = await buildPdfModel(e, term ?? null);
  const pdf = await pdfService.generateEnrolmentFormPdf(model);
  const contacts = [[e.emergencyContactName, e.emergencyContactMobile, e.emergencyContactRelationship],
    [e.emergencyContact2Name, e.emergencyContact2Mobile, e.emergencyContact2Relationship]]
    .filter(c => !isBlank(c[0]))
    .map(c => `<li>${htmlEscape([c[0], c[1], c[2] ? `(${c[2]})` : ''].filter(Boolean).join(' '))}</li>`).join('');
  const kids = e.children.map((c: any) => `<li>${htmlEscape(`${c.givenNames} ${c.familyName}`)}</li>`).join('');
  const body = `<p>Dear ${htmlEscape(e.guardian1Name)},</p>` +
    `<p>Please find attached the ${htmlEscape(model.programLabel)} student enrolment form for ${model.year} for your family, as held on our records.</p>` +
    `<p><strong>Children enrolled:</strong></p><ul>${kids}</ul>` +
    (contacts ? `<p><strong>Emergency contacts on file:</strong></p><ul>${contacts}</ul>` : '<p><strong>Emergency contacts on file:</strong> none yet. Please send us at least one.</p>') +
    `<p>Please check the details, including medical information, and contact us if anything needs correcting.</p>` +
    `<p>Thank you,<br/>${htmlEscape(model.orgName)}</p>`;
  const sent = await emailSender.send(to!, e.guardian1Name, `${model.programLabel} enrolment form ${model.year}`, body,
    { filename: `enrolment-form-${e.id}.pdf`, content: pdf });
  await audit(req, 'Enrolment.Email', 'ProgramEnrolment', e.id, `To=${to}, Sent=${sent}`);
  if (sent) res.status(204).end(); else res.status(502).send('Could not send. Check the email provider settings.');
}));

enrolmentsRouter.post('/:id/notify', h(async (req, res) => {
  const e = await load(req.params.id);
  if (!e) { res.status(404).end(); return; }
  const b = req.body ?? {};
  const category = matchEnum(b.category, ENUMS.NotificationCategory);
  if (!category) { res.status(400).send('Invalid category.'); return; }
  const channel = matchEnum(b.channel, ENUMS.NotificationChannel);
  if (!channel) { res.status(400).send('Invalid channel. Use Email, Sms, or Both.'); return; }
  if (isBlank(b.subject) || isBlank(b.body)) { res.status(400).send('Subject and message are required.'); return; }
  const recipients = guardianRecipients(e);
  if (!recipients.length) { res.status(400).send('This family has no email address or phone number on file.'); return; }
  const n = await sendNotification({ category, channel, subject: b.subject, body: b.body, adHocRecipients: recipients, sentByUserId: req.user!.id });
  await audit(req, 'Enrolment.Notify', 'ProgramEnrolment', e.id, `Category=${category}, Channel=${channel}, Recipients=${n.recipientCount}`);
  res.json({ notificationId: n.id, recipientCount: n.recipientCount, failureCount: n.failureCount });
}));
