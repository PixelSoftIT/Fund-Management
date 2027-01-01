import { exec, queryOne, query, withTx, type Queryable } from '../db';

// Membership numbers look like M-1001, M-1002 ... They are issued by the system, never typed in.
// One family keeps the same number every year, so a returning family (same household or same
// first-guardian email) is given the number it already has; everyone else gets the next number.
// The counter row is locked inside a transaction, so two staff saving at once never get the same number.

const FIRST = 1001;

async function ensureCounter(conn: Queryable) {
  await exec(
    `INSERT IGNORE INTO membership_counter (id, nextValue)
     SELECT 1, GREATEST(${FIRST}, COALESCE(MAX(CAST(SUBSTRING(membershipNumber, 3) AS UNSIGNED)), ${FIRST - 1}) + 1)
       FROM program_enrolments WHERE membershipNumber REGEXP '^M-[0-9]+$'`, [], conn);
}

export async function nextMembershipNumber(conn: Queryable): Promise<string> {
  await ensureCounter(conn);
  const row: any = await queryOne('SELECT nextValue FROM membership_counter WHERE id = 1 FOR UPDATE', [], conn);
  await exec('UPDATE membership_counter SET nextValue = nextValue + 1 WHERE id = 1', [], conn);
  return `M-${row.nextValue}`;
}

export async function numberForFamily(conn: Queryable, f: { householdId?: number | null; email?: string | null; excludeId?: number }): Promise<string> {
  const conds: string[] = []; const p: any[] = [];
  if (f.householdId) { conds.push('householdId = ?'); p.push(f.householdId); }
  if (f.email && f.email.trim()) { conds.push('LOWER(guardian1Email) = ?'); p.push(f.email.trim().toLowerCase()); }
  if (conds.length) {
    const hit: any = await queryOne(
      `SELECT membershipNumber FROM program_enrolments WHERE membershipNumber IS NOT NULL AND (${conds.join(' OR ')})
         ${f.excludeId ? 'AND id <> ?' : ''} ORDER BY id LIMIT 1`, f.excludeId ? [...p, f.excludeId] : p, conn);
    if (hit) return hit.membershipNumber;
  }
  return nextMembershipNumber(conn);
}

// Gives a number to enrolments saved before numbers were automatic. Safe to run on every start.
export async function backfillMembershipNumbers(): Promise<void> {
  const missing = await query('SELECT id FROM program_enrolments WHERE membershipNumber IS NULL ORDER BY id');
  for (const m of missing) {
    await withTx(async conn => {
      const e: any = await queryOne('SELECT id, householdId, guardian1Email, membershipNumber FROM program_enrolments WHERE id = ? FOR UPDATE', [m.id], conn);
      if (!e || e.membershipNumber) return;
      const n = await numberForFamily(conn, { householdId: e.householdId, email: e.guardian1Email, excludeId: e.id });
      await exec('UPDATE program_enrolments SET membershipNumber = ? WHERE id = ?', [n, e.id], conn);
    });
  }
}

// ---- Student barcode codes ------------------------------------------------------------------
// Every enrolled child has a short unique code (S-2001, S-2002 ...) printed as a barcode on their card.
// The code stays with the child when the enrolment form is edited, and is never reused.
async function nextStudentCode(conn: Queryable): Promise<string> {
  await exec('INSERT IGNORE INTO membership_counter (id, nextValue) VALUES (2, 2001)', [], conn);
  const row: any = await queryOne('SELECT nextValue FROM membership_counter WHERE id = 2 FOR UPDATE', [], conn);
  await exec('UPDATE membership_counter SET nextValue = nextValue + 1 WHERE id = 2', [], conn);
  return `S-${row.nextValue}`;
}

const norm = (v: any) => String(v ?? '').trim().toLowerCase();

// Decides each child's code on save: keep the code of the same child (same name and date of birth,
// else the same position), otherwise issue a new one.
// The code a returning student already has from an earlier year's enrolment, found by name and date of birth.
// Returns null when there is no match, or when that code is already taken by someone else in the same year.
export async function findReturningCode(conn: Queryable, k: { givenNames?: any; familyName?: any; dateOfBirth?: any }, programTermId: number, excludeEnrolmentId?: number | null, onlyFamilyEmails?: string[]): Promise<{ studentCode: string; lastTerm: string | null } | null> {
  if (!k.dateOfBirth || isBlankStr(k.givenNames) || isBlankStr(k.familyName)) return null;
  const rows: any[] = await query(
    `SELECT c.studentCode, e.programTermId, t.name AS termName FROM program_enrolment_children c
       JOIN program_enrolments e ON e.id = c.programEnrolmentId LEFT JOIN program_terms t ON t.id = e.programTermId
      WHERE c.studentCode IS NOT NULL AND LOWER(TRIM(c.givenNames)) = ? AND LOWER(TRIM(c.familyName)) = ? AND c.dateOfBirth = ?
        ${excludeEnrolmentId ? 'AND e.id <> ?' : ''}
        ${onlyFamilyEmails ? `AND (LOWER(e.guardian1Email) IN (${onlyFamilyEmails.map(() => '?').join(',') || "''"}) OR LOWER(e.guardian2Email) IN (${onlyFamilyEmails.map(() => '?').join(',') || "''"}))` : ''} ORDER BY e.id DESC`,
    [norm(k.givenNames), norm(k.familyName), k.dateOfBirth, ...(excludeEnrolmentId ? [excludeEnrolmentId] : []), ...(onlyFamilyEmails ? [...onlyFamilyEmails, ...onlyFamilyEmails] : [])], conn);
  for (const r of rows) {
    const taken = await queryOne(
      `SELECT c.id FROM program_enrolment_children c JOIN program_enrolments e ON e.id = c.programEnrolmentId
        WHERE c.studentCode = ? AND e.programTermId = ? ${excludeEnrolmentId ? 'AND e.id <> ?' : ''} LIMIT 1`,
      [r.studentCode, programTermId, ...(excludeEnrolmentId ? [excludeEnrolmentId] : [])], conn);
    if (!taken) return { studentCode: r.studentCode, lastTerm: r.termName ?? null };
  }
  return null;
}
const isBlankStr = (v: any) => String(v ?? '').trim() === '';

export async function assignStudentCodes(conn: Queryable, previous: any[], kids: any[], opts?: { programTermId: number; enrolmentId?: number | null; onlyFamilyEmails?: string[] }): Promise<string[]> {
  const used = new Set<number>();
  const result: (string | null)[] = kids.map(() => null);
  // A child sent with an explicit code (a parent editing their own form) keeps it if it is one of this form's codes.
  kids.forEach((k, i) => {
    if (!k.keepCode) return;
    const j = previous.findIndex((p, pi) => !used.has(pi) && p.studentCode === k.keepCode);
    if (j >= 0) { used.add(j); result[i] = previous[j].studentCode; }
  });
  kids.forEach((k, i) => {
    if (result[i]) return;
    const j = previous.findIndex((p, pi) => !used.has(pi) && p.studentCode && norm(p.givenNames) === norm(k.givenNames)
      && norm(p.familyName) === norm(k.familyName) && String(p.dateOfBirth ?? '') === String(k.dateOfBirth ?? ''));
    if (j >= 0) { used.add(j); result[i] = previous[j].studentCode; }
  });
  for (let i = 0; i < kids.length; i++) {
    if (result[i]) continue;
    const j = previous.findIndex((p, pi) => !used.has(pi) && p.studentCode && p.position === i + 1 && norm(p.givenNames) === norm(kids[i].givenNames));
    if (j >= 0) { used.add(j); result[i] = previous[j].studentCode; }
  }
  // A student enrolled in an earlier year keeps their code (matched by name and date of birth).
  if (opts) {
    for (let i = 0; i < kids.length; i++) {
      if (result[i]) continue;
      const hit = await findReturningCode(conn, kids[i], opts.programTermId, opts.enrolmentId, opts.onlyFamilyEmails);
      if (hit && !result.includes(hit.studentCode)) result[i] = hit.studentCode;
    }
  }
  for (let i = 0; i < kids.length; i++) if (!result[i]) result[i] = await nextStudentCode(conn);
  return result as string[];
}

export async function backfillStudentCodes(): Promise<void> {
  const missing = await query('SELECT id FROM program_enrolment_children WHERE studentCode IS NULL ORDER BY id');
  for (const m of missing) {
    await withTx(async conn => {
      const c: any = await queryOne('SELECT id, studentCode FROM program_enrolment_children WHERE id = ? FOR UPDATE', [m.id], conn);
      if (!c || c.studentCode) return;
      await exec('UPDATE program_enrolment_children SET studentCode = ? WHERE id = ?', [await nextStudentCode(conn), c.id], conn);
    });
  }
}
