import { queryOne } from '../db';

// The temple's life members, uploaded from the old membership database. A family is matched by
// the old membership number or by a guardian's email address.
export async function findLifeMember(opts: { number?: string | null; emails?: (string | null | undefined)[] }): Promise<any | null> {
  const num = (opts.number ?? '').trim();
  if (num) {
    const hit = await queryOne('SELECT * FROM life_members WHERE lifeMemberNumber = ? LIMIT 1', [num]);
    if (hit) return hit;
  }
  for (const e of (opts.emails ?? [])) {
    const email = (e ?? '').trim().toLowerCase();
    if (!email) continue;
    const hit = await queryOne('SELECT * FROM life_members WHERE LOWER(email) = ? ORDER BY id LIMIT 1', [email]);
    if (hit) return hit;
  }
  return null;
}
