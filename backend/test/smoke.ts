// End-to-end test: starts the real API against a real MySQL database and exercises every route.
// Stripe / email / SMS are replaced with recorders (no real money or messages), but the Stripe
// webhook signature check is the real one.
//
// Run:  TEST_DATABASE_URL=mysql://user:pass@localhost:3306/cgp_test npm test
// WARNING: this DROPS and re-creates the database named in TEST_DATABASE_URL.
import assert from 'node:assert/strict';
import mysql from 'mysql2/promise';
import Stripe from 'stripe';

const dbUrl = process.env.TEST_DATABASE_URL;
if (!dbUrl) throw new Error('Set TEST_DATABASE_URL (a throwaway database - it will be wiped).');

process.env.DATABASE_URL = dbUrl;
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123456';
process.env.ADMIN_EMAIL = 'Admin@Example.org';
process.env.ADMIN_PASSWORD = 'Adm1n-Passw0rd!';
process.env.STRIPE_SECRET_KEY = 'sk_test_dummy';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_secret';
process.env.FRONTEND_URL = 'https://app.example.org';

let passed = 0;
const ok = (name: string) => { passed++; console.log('  ok  ' + name); };

async function main() {
  const u = new URL(dbUrl!);
  const dbName = u.pathname.slice(1);
  const admin = await mysql.createConnection({ host: u.hostname, port: Number(u.port || 3306), user: decodeURIComponent(u.username), password: decodeURIComponent(u.password) });
  await admin.query(`DROP DATABASE IF EXISTS \`${dbName}\``);
  await admin.query(`CREATE DATABASE \`${dbName}\` CHARACTER SET utf8mb4`);
  await admin.end();

  const { bootstrap } = await import('../src/bootstrap');
  const { createApp } = await import('../src/app');
  const { query, exec, closePool, ensureSchema } = await import('../src/db');
  const { stripeService } = await import('../src/services/stripe');
  const { emailSender } = await import('../src/services/email');
  const { smsSender } = await import('../src/services/sms');

  // ----- recorders -----
  const emails: any[] = []; const sms: any[] = [];
  (emailSender as any).send = async (to: string, name: string, subject: string, html: string, att?: any) => { emails.push({ to, name, subject, html, att }); return true; };
  (smsSender as any).send = async (to: string, body: string) => { sms.push({ to, body }); return true; };
  let intentSeq = 0;
  (stripeService as any).createPaymentIntent = async (amount: number, currency: string, email: string, metadata: any) =>
    ({ id: `pi_test_${++intentSeq}`, client_secret: `pi_test_${intentSeq}_secret`, amount, currency, metadata });
  (stripeService as any).createPaymentLink = async (amount: number, _c: string, name: string) => ({ id: 'plink_1', url: `https://pay.example/${encodeURIComponent(name)}-${amount}` });

  await bootstrap();
  await bootstrap(); // must be idempotent
  ok('bootstrap runs twice without error');

  const app = createApp({ rateLimits: false });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${(server.address() as any).port}`;

  async function call(method: string, path: string, opts: { token?: string; body?: any; raw?: string; headers?: Record<string, string> } = {}) {
    const headers: Record<string, string> = { ...(opts.headers ?? {}) };
    if (opts.token) headers.Authorization = 'Bearer ' + opts.token;
    let body: any;
    if (opts.raw !== undefined) { body = opts.raw; headers['Content-Type'] = 'application/json'; }
    else if (opts.body !== undefined) { body = JSON.stringify(opts.body); headers['Content-Type'] = 'application/json'; }
    const r = await fetch(base + path, { method, headers, body });
    const buf = Buffer.from(await r.arrayBuffer());
    const text = buf.toString('utf8');
    let json: any; try { json = JSON.parse(text); } catch { json = undefined; }
    return { status: r.status, text, json, buf, headers: r.headers };
  }
  const expectStatus = (r: any, s: number, what: string) => assert.equal(r.status, s, `${what}: expected ${s}, got ${r.status} ${r.text.slice(0, 300)}`);

  // =========================== health / settings ===========================
  let r = await call('GET', '/health'); expectStatus(r, 200, 'health'); assert.equal(r.json.status, 'healthy');
  // security headers and error pages that reveal nothing
  assert.equal(r.headers.get('x-powered-by'), null, 'server software is not advertised');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff'); assert.equal(r.headers.get('x-frame-options'), 'DENY');
  assert.ok(String(r.headers.get('content-security-policy')).includes("frame-ancestors 'none'")); assert.ok(r.headers.get('strict-transport-security'));
  { const a = await call('GET', '/api/my-enrolments'); expectStatus(a, 401, 'needs a login'); assert.equal(a.headers.get('cache-control'), 'no-store', 'API answers are not cached');
    const bad = await call('POST', '/api/auth/login', { raw: '{not json' }); expectStatus(bad, 400, 'bad json'); assert.ok(!/at |node_modules|SyntaxError|Unexpected/.test(bad.text), 'no stack trace on a bad request');
    const nf = await call('GET', '/api/definitely-not-a-route'); assert.equal(nf.status, 404); assert.equal(nf.text, '', 'a missing page says nothing');
    const lg = await call('POST', '/api/auth/login', { body: { email: 'nobody@example.org', password: 'x' } }); assert.equal(lg.status, 401); assert.equal(lg.text, 'Invalid email or password.'); }
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  r = await call('GET', '/api/settings'); expectStatus(r, 200, 'settings'); assert.equal(r.json.name, 'Our Community'); assert.equal(r.json.programsEnabled, true);
  assert.equal(r.json.receiptFooterText, undefined);
  ok('health + public settings (camelCase, booleans are real booleans)');

  r = await call('GET', '/api/nope'); expectStatus(r, 404, 'unknown route');
  r = await call('GET', '/api/funds/abc'); expectStatus(r, 404, 'non-numeric id');
  ok('unknown routes / non-numeric ids give 404');

  // =========================== auth ===========================
  r = await call('POST', '/api/auth/register', { body: { fullName: 'Weak', email: 'weak@example.org', password: 'short', phone: '1' } });
  expectStatus(r, 400, 'weak password'); assert.ok(Array.isArray(r.json) && r.json.length >= 3);
  r = await call('POST', '/api/auth/register', { body: { fullName: 'Pat Parent', email: 'Pat@Example.org', password: 'Str0ng-Password!', phone: '0400' } });
  expectStatus(r, 200, 'register'); assert.deepEqual(r.json.roles, ['Member']); assert.ok(r.json.token && r.json.refreshToken);
  const memberAuth = r.json;
  r = await call('POST', '/api/auth/register', { body: { fullName: 'Pat Dup', email: 'pat@example.org', password: 'Str0ng-Password!', phone: '0400' } });
  expectStatus(r, 409, 'duplicate email (case-insensitive)');
  ok('register: policy enforced, member role only, duplicate rejected');

  r = await call('POST', '/api/auth/login', { body: { email: 'admin@example.org', password: 'Adm1n-Passw0rd!' } });
  expectStatus(r, 200, 'admin login'); assert.ok(r.json.roles.includes('Admin'));
  const adminAuth = r.json; const A = adminAuth.token;
  assert.equal(r.json.memberId, null);
  ok('admin bootstrapped from ADMIN_EMAIL/ADMIN_PASSWORD can log in');

  r = await call('POST', '/api/auth/login', { body: { email: 'pat@example.org', password: 'wrong' } }); expectStatus(r, 401, 'bad login');
  assert.equal(r.text, 'Invalid email or password.');
  // lockout: 5 failures then the right password is refused
  await call('POST', '/api/auth/register', { body: { fullName: 'Lock Me', email: 'lock@example.org', password: 'Str0ng-Password!', phone: '1' } });
  for (let i = 0; i < 5; i++) await call('POST', '/api/auth/login', { body: { email: 'lock@example.org', password: 'nope' } });
  r = await call('POST', '/api/auth/login', { body: { email: 'lock@example.org', password: 'Str0ng-Password!' } });
  expectStatus(r, 401, 'locked out after 5 failures');
  ok('login failures + 5-strike lockout');

  // refresh rotation
  r = await call('POST', '/api/auth/refresh', { body: { refreshToken: memberAuth.refreshToken } });
  expectStatus(r, 200, 'refresh'); assert.notEqual(r.json.refreshToken, memberAuth.refreshToken);
  const rotated = r.json;
  r = await call('POST', '/api/auth/refresh', { body: { refreshToken: memberAuth.refreshToken } });
  expectStatus(r, 401, 'old refresh token reuse');
  r = await call('POST', '/api/auth/logout', { token: rotated.token, body: { refreshToken: rotated.refreshToken } }); expectStatus(r, 204, 'logout');
  r = await call('POST', '/api/auth/refresh', { body: { refreshToken: rotated.refreshToken } }); expectStatus(r, 401, 'refresh after logout');
  ok('refresh-token rotation, reuse rejected, logout revokes');

  // password reset
  r = await call('POST', '/api/auth/forgot-password', { body: { email: 'nobody@example.org' } }); expectStatus(r, 200, 'forgot unknown');
  const before = emails.length;
  r = await call('POST', '/api/auth/forgot-password', { body: { email: 'pat@example.org' } }); expectStatus(r, 200, 'forgot');
  assert.equal(emails.length, before + 1);
  const token = /<code>([0-9a-f]+)<\/code>/.exec(emails[emails.length - 1].html)![1];
  r = await call('POST', '/api/auth/reset-password', { body: { email: 'pat@example.org', token: 'bad', newPassword: 'N3w-Password!!' } }); expectStatus(r, 400, 'bad reset token');
  r = await call('POST', '/api/auth/reset-password', { body: { email: 'pat@example.org', token, newPassword: 'weak' } }); expectStatus(r, 400, 'weak new password');
  r = await call('POST', '/api/auth/reset-password', { body: { email: 'pat@example.org', token, newPassword: 'N3w-Password!!' } }); expectStatus(r, 204, 'reset');
  r = await call('POST', '/api/auth/reset-password', { body: { email: 'pat@example.org', token, newPassword: 'N3w-Password!!2' } }); expectStatus(r, 400, 'token single-use');
  r = await call('POST', '/api/auth/login', { body: { email: 'pat@example.org', password: 'N3w-Password!!' } }); expectStatus(r, 200, 'login with new password');
  const pat = r.json;
  ok('forgot/reset password (no account enumeration, single-use, policy enforced)');

  // authorization
  r = await call('GET', '/api/admin/dashboard'); expectStatus(r, 401, 'no token');
  r = await call('GET', '/api/admin/dashboard', { token: pat.token }); expectStatus(r, 403, 'member on admin route');
  r = await call('GET', '/api/admin/dashboard', { token: 'garbage' }); expectStatus(r, 401, 'garbage token');
  ok('401 without token, 403 for wrong role');

  // roles
  r = await call('GET', '/api/admin/users', { token: A }); expectStatus(r, 200, 'users'); assert.ok(r.json.length >= 3);
  const patUser = r.json.find((x: any) => x.email === 'pat@example.org');
  r = await call('POST', `/api/admin/users/${patUser.id}/assign-role`, { token: A, body: { role: 'Superuser' } }); expectStatus(r, 400, 'bad role');
  r = await call('POST', `/api/admin/users/${patUser.id}/assign-role`, { token: A, body: { role: 'ProgramCoordinator' } }); expectStatus(r, 204, 'assign');
  r = await call('POST', `/api/admin/users/${patUser.id}/assign-role`, { token: A, body: { role: 'ProgramCoordinator' } }); expectStatus(r, 204, 'assign again is a no-op');
  r = await call('POST', '/api/auth/login', { body: { email: 'pat@example.org', password: 'N3w-Password!!' } });
  assert.deepEqual(r.json.roles.sort(), ['Member', 'ProgramCoordinator']);
  r = await call('POST', `/api/admin/users/${patUser.id}/remove-role`, { token: A, body: { role: 'ProgramCoordinator' } }); expectStatus(r, 204, 'remove');
  r = await call('POST', '/api/admin/users/nope/assign-role', { token: A, body: { role: 'Member' } }); expectStatus(r, 404, 'unknown user');
  ok('admin role assignment');

  // =========================== settings update ===========================
  r = await call('PUT', '/api/settings', { token: A, body: { name: 'Dhamma Sarana Temple', type: 'Bogus', tagline: '', contactEmail: '', contactPhone: '', address: '1 Temple Rd', logoUrl: null, currency: 'AUD', programsLabel: 'Daham Pasala', programsEnabled: true, receiptFooterText: 'Thank you' } });
  expectStatus(r, 400, 'bad org type');
  r = await call('PUT', '/api/settings', { token: A, body: { name: 'Dhamma Sarana Temple', type: 'temple', tagline: 'Peace', contactEmail: 'o@x.org', contactPhone: '1', address: '1 Temple Rd', logoUrl: null, currency: 'AUD', programsLabel: 'Daham Pasala', programsEnabled: true, receiptFooterText: 'Thank you' } });
  expectStatus(r, 200, 'settings update'); assert.equal(r.json.type, 'Temple'); assert.equal(r.json.currency, 'aud');
  ok('organization settings update (enum normalised, currency lower-cased)');

  // =========================== projects & funds ===========================
  r = await call('POST', '/api/projects', { token: A, body: { name: 'Hall', description: 'New hall', status: 'Bad' } }); expectStatus(r, 400, 'bad project status');
  r = await call('POST', '/api/projects', { token: A, body: { name: 'Hall', description: 'New hall', status: 'inprogress', budget: 50000, startDate: '2026-01-01', targetCompletionDate: '2027-01-01', managerName: 'Bob', managerContact: 'b@x.org' } });
  expectStatus(r, 201, 'create project'); assert.equal(r.json.status, 'InProgress'); assert.equal(r.json.budget, 50000); assert.equal(r.json.startDate, '2026-01-01');
  const projectId = r.json.id;
  r = await call('POST', '/api/funds', { token: A, body: { name: 'Hall Fund', description: 'd', category: 'Building', goalAmount: 1000, allowNonMemberDonations: true, endDateUtc: null, projectId: 9999 } }); expectStatus(r, 400, 'fund bad project');
  r = await call('POST', '/api/funds', { token: A, body: { name: 'Hall Fund', description: 'd', category: 'Building', goalAmount: 1000, allowNonMemberDonations: true, endDateUtc: null, projectId } });
  expectStatus(r, 201, 'create fund'); const fundId = r.json.id; assert.equal(r.json.raisedAmount, 0); assert.equal(r.json.projectName, 'Hall');
  r = await call('POST', '/api/funds', { token: A, body: { name: 'Members Only', description: 'd', category: 'General', allowNonMemberDonations: false } }); const memberOnlyFund = r.json.id;
  r = await call('PUT', `/api/funds/${fundId}`, { token: A, body: { name: 'Hall Fund 2', description: 'd', category: 'Building', goalAmount: 2000, allowNonMemberDonations: true, projectId } }); expectStatus(r, 204, 'update fund');
  r = await call('GET', '/api/funds'); expectStatus(r, 200, 'public funds'); assert.equal(r.json.length, 2);
  r = await call('GET', `/api/funds/${fundId}`); assert.equal(r.json.name, 'Hall Fund 2'); assert.equal(r.json.goalAmount, 2000);
  r = await call('PATCH', `/api/projects/${projectId}/status`, { token: A, body: { status: 'Completed' } }); expectStatus(r, 204, 'status');
  r = await call('GET', `/api/projects/${projectId}`); assert.equal(r.json.status, 'Completed'); assert.match(r.json.completedDate, /^\d{4}-\d{2}-\d{2}$/); assert.equal(r.json.fundCount, 2 - 1); assert.equal(r.json.funds[0].projectName, 'Hall');
  r = await call('PUT', `/api/projects/${projectId}`, { token: A, body: { name: 'Hall', description: 'New hall', status: 'InProgress', budget: 60000 } }); expectStatus(r, 204, 'update project');
  ok('projects & funds CRUD, DTO shapes (dates, decimals, nested funds)');

  // =========================== households / members ===========================
  r = await call('POST', '/api/members/households', { token: A, body: { householdName: 'Perera', address: '2 St', city: 'Melbourne', postalCode: '3000',
    members: [{ firstName: 'Pat', lastName: 'Parent', email: 'pat@example.org', phone: '0400', dateOfBirth: '1980-05-05', roleInHousehold: 'HeadOfHousehold' }, { firstName: 'Sam', lastName: 'Parent', email: 's@x.org', phone: '1', dateOfBirth: null, roleInHousehold: 'Spouse' }],
    programParticipants: [{ firstName: 'Kid', lastName: 'Parent', dateOfBirth: '2015-01-01', programGroup: 'Year 4', allergiesOrNotes: null, parentContactEmail: 'pat@example.org', parentContactPhone: '0400' }] } });
  expectStatus(r, 201, 'create household');
  r = await call('POST', '/api/members/households', { token: A, body: { householdName: 'X', address: '', city: '', postalCode: '', members: [{ firstName: 'a', lastName: 'b', email: '', phone: '', roleInHousehold: 'Nope' }] } }); expectStatus(r, 400, 'bad member role');
  r = await call('GET', '/api/members?search=pat', { token: A }); expectStatus(r, 200, 'members'); assert.equal(r.json.length, 2 - 1 + 0 === 1 ? 1 : 1); assert.equal(r.json[0].householdName, 'Perera');
  const patMember = r.json[0];
  r = await call('GET', '/api/members/households', { token: A }); assert.equal(r.json[0].memberCount, 2); assert.equal(r.json[0].participantCount, 1);
  // link Pat's login to the member record (this is what an admin does in SQL / future UI)
  await exec('UPDATE users SET memberId = ? WHERE email = ?', [patMember.id, 'pat@example.org']);
  r = await call('POST', '/api/auth/login', { body: { email: 'pat@example.org', password: 'N3w-Password!!' } }); const patLinked = r.json; assert.equal(patLinked.memberId, patMember.id);
  r = await call('GET', '/api/members/me', { token: patLinked.token }); expectStatus(r, 200, 'me'); assert.equal(r.json.household.members.length, 2); assert.equal(r.json.household.programParticipants[0].programGroup, 'Year 4');
  r = await call('GET', '/api/members/me', { token: memberAuth.token }); expectStatus(r, 404, 'me without member link');
  r = await call('GET', '/api/members', { token: patLinked.token }); expectStatus(r, 403, 'members list is admin-only');
  ok('households/members, /me for linked and unlinked accounts');

  // =========================== contacts ===========================
  r = await call('POST', '/api/contacts', { token: A, body: { firstName: 'Con', lastName: 'Tact', email: 'c@x.org', phone: '555', notes: 'n' } }); expectStatus(r, 200, 'create contact'); const contactId = r.json.id;
  r = await call('PUT', `/api/contacts/${contactId}`, { token: A, body: { firstName: 'Con', lastName: 'Tact2', email: 'c@x.org', phone: '555', notes: null } }); expectStatus(r, 204, 'update contact');
  r = await call('GET', '/api/contacts?search=TACT2', { token: A }); assert.equal(r.json.length, 1);
  r = await call('GET', '/api/contacts', { token: patLinked.token }); expectStatus(r, 403, 'contacts need staff role');
  ok('contacts CRUD + search');

  // =========================== events ===========================
  const future = new Date(Date.now() + 7 * 86400000).toISOString();
  r = await call('POST', '/api/events', { token: A, body: { title: 'Vesak', description: 'd', startUtc: future, endUtc: null, location: 'Hall', ticketPrice: 10, capacity: 3, openToPublic: true, linkedFundId: fundId, projectIds: [projectId, projectId] } });
  expectStatus(r, 201, 'create event'); const eventId = r.json.id;
  r = await call('POST', '/api/events', { token: A, body: { title: 'Members night', description: 'd', startUtc: future, location: 'Hall', openToPublic: false, projectIds: [] } }); const memberEvent = r.json.id;
  r = await call('POST', '/api/events', { token: A, body: { title: 'Old', description: 'd', startUtc: '2020-01-01T00:00:00Z', location: 'Hall', openToPublic: true } });
  r = await call('GET', '/api/events'); assert.equal(r.json.length, 2, 'only upcoming events'); assert.equal(r.json[0].linkedProjects.length, 1); assert.equal(r.json[0].linkedProjects[0].name, 'Hall');
  assert.equal(r.json[0].startUtc, new Date(future).toISOString());
  r = await call('GET', '/api/events/all', { token: A }); assert.equal(r.json.length, 3);
  r = await call('POST', '/api/events/register', { body: { eventId, attendeeName: 'Guest', attendeeEmail: 'g@x.org', guestCount: 2 } }); expectStatus(r, 200, 'register'); assert.equal(r.json.requiresPayment, true);
  r = await call('POST', '/api/events/register', { body: { eventId, attendeeName: 'Guest2', attendeeEmail: 'g2@x.org', guestCount: 2 } }); expectStatus(r, 400, 'over capacity');
  r = await call('POST', '/api/events/register', { body: { eventId: memberEvent, attendeeName: 'Guest', attendeeEmail: 'g@x.org', guestCount: 1 } }); expectStatus(r, 403, 'members-only event, anonymous');
  r = await call('POST', '/api/events/register', { token: patLinked.token, body: { eventId: memberEvent, attendeeName: 'Pat', attendeeEmail: 'p@x.org', guestCount: 1 } }); expectStatus(r, 200, 'members-only event, signed in');
  r = await call('GET', `/api/events/${eventId}/registrations`, { token: A }); assert.equal(r.json.length, 1); assert.equal(r.json[0].guestCount, 2);
  r = await call('PUT', `/api/events/${eventId}`, { token: A, body: { title: 'Vesak 2', description: 'd', startUtc: future, location: 'Hall', ticketPrice: 10, capacity: 10, openToPublic: true, projectIds: [] } }); expectStatus(r, 204, 'update event');
  r = await call('GET', '/api/events'); assert.equal(r.json.find((e: any) => e.id === eventId).linkedProjects.length, 0); assert.equal(r.json.find((e: any) => e.id === eventId).registeredCount, 1);
  r = await call('POST', `/api/events/${memberEvent}/deactivate`, { token: A }); expectStatus(r, 204, 'deactivate');
  r = await call('GET', '/api/events'); assert.equal(r.json.length, 1);
  ok('events: many-to-many projects, upcoming vs all, capacity, members-only, update, deactivate');

  // =========================== payments / webhook / receipts ===========================
  r = await call('POST', '/api/payments/create-intent', { body: { fundId, amount: 0, donorName: 'D', donorEmail: 'd@x.org' } }); expectStatus(r, 400, 'zero amount');
  r = await call('POST', '/api/payments/create-intent', { body: { fundId, amount: 25, donorName: 'D', donorEmail: '' } }); expectStatus(r, 400, 'no email');
  r = await call('POST', '/api/payments/create-intent', { body: { fundId: memberOnlyFund, amount: 25, donorName: 'D', donorEmail: 'd@x.org' } }); expectStatus(r, 403, 'member-only fund, anonymous');
  r = await call('POST', '/api/payments/create-intent', { body: { fundId, amount: 25.5, currency: 'AUD', isAnonymous: false, donorName: 'Dee Donor', donorEmail: 'dee@x.org', donorPhone: '1', eventId: null, notes: 'n' } });
  expectStatus(r, 200, 'create intent'); assert.ok(r.json.clientSecret.startsWith('pi_test_')); const donationId = r.json.donationId;
  r = await call('GET', `/api/payments/${donationId}/status`); assert.equal(r.json.status, 'Pending'); assert.equal(r.json.amount, 25.5); assert.equal(r.json.currency, 'aud');
  r = await call('POST', '/api/payments/create-intent', { token: patLinked.token, body: { fundId, amount: 10, donorName: 'Pat', donorEmail: 'pat@example.org', isAnonymous: true } }); const memberDonation = r.json.donationId;

  const secret = process.env.STRIPE_WEBHOOK_SECRET!;
  const evt = (type: string, id: string) => JSON.stringify({ id: 'evt_' + Math.random().toString(36).slice(2), object: 'event', type, data: { object: { id, object: 'payment_intent', latest_charge: 'ch_1' } } });
  const signed = (payload: string) => ({ 'stripe-signature': Stripe.webhooks.generateTestHeaderString({ payload, secret }) });
  let payload = evt('payment_intent.succeeded', 'pi_test_1');
  r = await call('POST', '/api/payments/webhook', { raw: payload, headers: { 'stripe-signature': 't=1,v1=deadbeef' } }); expectStatus(r, 400, 'bad signature');
  r = await call('POST', '/api/payments/webhook', { raw: payload }); expectStatus(r, 400, 'missing signature');
  const emailsBefore = emails.length;
  r = await call('POST', '/api/payments/webhook', { raw: payload, headers: signed(payload) }); expectStatus(r, 200, 'webhook ok');
  r = await call('GET', `/api/payments/${donationId}/status`); assert.equal(r.json.status, 'Succeeded');
  assert.equal(emails.length, emailsBefore + 1, 'receipt emailed'); const rcpt = emails[emails.length - 1];
  assert.match(rcpt.subject, /^Your receipt RCPT-\d{4}-0001$/); assert.ok(rcpt.att.content.subarray(0, 4).toString() === '%PDF');
  r = await call('POST', '/api/payments/webhook', { raw: payload, headers: signed(payload) }); expectStatus(r, 200, 'webhook replay');
  assert.equal(emails.length, emailsBefore + 1, 'replay does not send a second receipt');
  payload = evt('payment_intent.payment_failed', 'pi_test_2');
  r = await call('POST', '/api/payments/webhook', { raw: payload, headers: signed(payload) }); expectStatus(r, 200, 'failed webhook');
  r = await call('GET', `/api/payments/${memberDonation}/status`); assert.equal(r.json.status, 'Failed'); assert.equal(r.json.donorName, 'Anonymous');
  ok('Stripe: intent creation, REAL signature verification, success/failure webhooks, idempotent receipt');

  r = await call('GET', '/api/receipts', { token: A }); expectStatus(r, 200, 'receipts'); assert.equal(r.json.length, 1); assert.equal(r.json[0].amount, 25.5); assert.equal(r.json[0].fundName, 'Hall Fund 2'); assert.equal(r.json[0].emailedSuccessfully, true);
  const receiptId = r.json[0].id;
  r = await call('GET', `/api/receipts/${receiptId}/pdf`, { token: A }); expectStatus(r, 200, 'receipt pdf'); assert.equal(r.buf.subarray(0, 4).toString(), '%PDF'); assert.equal(r.headers.get('content-type'), 'application/pdf');
  await Bun_writeFile('/tmp/receipt.pdf', r.buf);
  r = await call('GET', `/api/receipts/${receiptId}/pdf`, { token: patLinked.token }); expectStatus(r, 403, "member cannot open someone else's receipt");
  r = await call('POST', `/api/receipts/${receiptId}/resend`, { token: A }); expectStatus(r, 204, 'resend');
  r = await call('POST', '/api/payments/email-payment-link', { token: A, body: { fundId, amount: 40, recipientName: 'Rec', recipientEmail: 'rec@x.org', recipientPhone: '0412' } });
  expectStatus(r, 200, 'payment link'); assert.equal(r.json.emailed, true); assert.equal(r.json.texted, true); assert.ok(r.json.paymentLinkUrl.startsWith('https://pay.example/'));
  r = await call('POST', '/api/payments/email-payment-link', { token: patLinked.token, body: { fundId, amount: 40, recipientName: 'R', recipientEmail: 'r@x.org' } }); expectStatus(r, 403, 'payment link needs finance role');
  ok('receipts list/pdf/resend (PDF is valid, access-controlled), emailed payment link + SMS');

  // =========================== invoices ===========================
  r = await call('POST', '/api/invoices', { token: A, body: { billToName: 'Bill', billToEmail: 'bill@x.org', dueDate: '2027-01-31', lineItems: [], createPaymentLink: false } }); expectStatus(r, 400, 'invoice without items');
  r = await call('POST', '/api/invoices', { token: A, body: { memberId: null, contactId: contactId, billToName: 'Bill', billToEmail: 'bill@x.org', dueDate: '2027-01-31', notes: 'Pay soon', fundId, projectId, lineItems: [{ description: 'Hall hire', quantity: 2, unitPrice: 50 }, { description: 'Cleaning', quantity: 1, unitPrice: 25.25 }], createPaymentLink: true } });
  expectStatus(r, 200, 'create invoice'); assert.match(r.json.invoiceNumber, /^INV-\d{4}-0001$/); assert.equal(r.json.total, 125.25); assert.equal(r.json.status, 'Draft'); assert.ok(r.json.stripePaymentLinkUrl); assert.equal(r.json.dueDate, '2027-01-31'); assert.equal(r.json.lineItems.length, 2);
  const invId = r.json.id;
  r = await call('POST', '/api/invoices', { token: A, body: { billToName: 'B2', billToEmail: 'b2@x.org', dueDate: '2027-02-01', lineItems: [{ description: 'x', quantity: 1, unitPrice: 1 }], createPaymentLink: false } }); assert.match(r.json.invoiceNumber, /-0002$/);
  r = await call('GET', '/api/invoices?status=draft', { token: A }); assert.equal(r.json.length, 2);
  r = await call('POST', `/api/invoices/${invId}/send`, { token: A }); expectStatus(r, 204, 'send invoice');
  const inv = emails[emails.length - 1]; assert.match(inv.subject, /^Invoice INV-/); assert.ok(inv.html.includes('125.25')); assert.ok(inv.html.includes('January 31, 2027')); assert.equal(inv.att.content.subarray(0, 4).toString(), '%PDF');
  r = await call('GET', `/api/invoices/${invId}`, { token: A }); assert.equal(r.json.status, 'Sent'); assert.ok(r.json.sentAtUtc);
  r = await call('GET', `/api/invoices/${invId}/pdf`, { token: A }); expectStatus(r, 200, 'invoice pdf'); await Bun_writeFile('/tmp/invoice.pdf', r.buf);
  r = await call('POST', `/api/invoices/${invId}/void`, { token: A }); expectStatus(r, 204, 'void');
  r = await call('GET', '/api/invoices/999', { token: A }); expectStatus(r, 404, 'missing invoice');
  r = await call('GET', '/api/invoices', { token: patLinked.token }); expectStatus(r, 403, 'invoices need finance role');
  ok('invoices: numbering, totals, payment link, send (email + PDF), pdf, void, filters');

  // =========================== finance ===========================
  r = await call('POST', '/api/finance/expenses', { token: A, body: { description: 'Paint', category: 'Supplies', amount: 300.75, vendor: 'Bunnings', expenseDate: '2026-11-01', projectId, fundId: null, receiptUrl: null } });
  expectStatus(r, 200, 'expense'); assert.equal(r.json.status, 'Pending'); const expId = r.json.id;
  r = await call('POST', '/api/finance/expenses', { token: A, body: { description: 'Rejected one', category: 'Other', amount: 999, expenseDate: '2026-11-02', projectId } }); const rejId = r.json.id;
  r = await call('POST', `/api/finance/expenses/${expId}/approve`, { token: A }); expectStatus(r, 204, 'approve');
  r = await call('POST', `/api/finance/expenses/${rejId}/reject`, { token: A }); expectStatus(r, 204, 'reject');
  r = await call('POST', `/api/finance/expenses/${expId}/mark-paid`, { token: A }); expectStatus(r, 204, 'mark paid');
  r = await call('GET', `/api/finance/expenses?projectId=${projectId}`, { token: A }); assert.equal(r.json.length, 2); assert.equal(r.json.find((e: any) => e.id === expId).status, 'Paid'); assert.equal(r.json[0].projectName, 'Hall');
  r = await call('POST', '/api/finance/income', { token: A, body: { source: 'Cash box', description: null, amount: 200, incomeDate: '2026-11-03', method: 'cash', projectId, fundId: null } }); expectStatus(r, 200, 'income'); assert.equal(r.json.method, 'Cash');
  r = await call('POST', '/api/finance/income', { token: A, body: { source: 'x', amount: 1, incomeDate: '2026-11-03', method: 'Barter' } }); expectStatus(r, 400, 'bad income method');
  r = await call('GET', `/api/finance/projects/${projectId}/summary`, { token: A });
  assert.deepEqual({ ...r.json }, { projectId, projectName: 'Hall', totalDonations: 25.5, totalManualIncome: 200, totalIncome: 225.5, totalExpenses: 300.75, netBalance: -75.25, budget: 60000 });
  r = await call('GET', '/api/finance/income', { token: A }); assert.equal(r.json.length, 1);
  const audits = await query('SELECT action FROM audit_logs ORDER BY id'); assert.ok(audits.some(a => a.action === 'Expense.Approve') && audits.some(a => a.action === 'Invoice.Send'));
  ok('finance: expenses approval flow, income, project summary maths, audit log');

  // =========================== notifications ===========================
  r = await call('POST', '/api/notifications/groups', { token: A, body: { name: 'Volunteers', description: 'd' } }); expectStatus(r, 200, 'group'); const groupId = r.json.id;
  r = await call('POST', `/api/notifications/groups/${groupId}/recipients`, { token: A, body: { memberId: patMember.id } }); expectStatus(r, 204, 'add member recipient');
  r = await call('POST', `/api/notifications/groups/${groupId}/recipients`, { token: A, body: { contactId, displayName: 'Con T' } }); expectStatus(r, 204, 'add contact recipient');
  r = await call('POST', `/api/notifications/groups/${groupId}/recipients`, { token: A, body: { email: 'adhoc@x.org', phone: '0499', displayName: 'Ad Hoc' } });
  r = await call('POST', `/api/notifications/groups/${groupId}/recipients`, { token: A, body: { email: 'nophone@x.org', displayName: 'No Phone' } });
  r = await call('GET', '/api/notifications/groups', { token: A }); assert.equal(r.json[0].recipientCount, 4);
  r = await call('GET', `/api/notifications/groups/${groupId}/recipients`, { token: A }); assert.equal(r.json.length, 4); assert.equal(r.json[0].name, 'Pat Parent'); assert.equal(r.json[0].email, 'pat@example.org'); assert.equal(r.json[1].name, 'Con T');
  const delId = r.json[3].id;
  r = await call('DELETE', `/api/notifications/groups/${groupId}/recipients/${delId}`, { token: A }); expectStatus(r, 204, 'remove recipient');
  r = await call('DELETE', `/api/notifications/groups/${groupId}/recipients/${delId}`, { token: A }); expectStatus(r, 404, 'remove again');
  const sBefore = sms.length;
  r = await call('POST', '/api/notifications/send', { token: A, body: { category: 'Bad', channel: 'Email', subject: 's', body: 'b', groupId } }); expectStatus(r, 400, 'bad category');
  r = await call('POST', '/api/notifications/send', { token: A, body: { category: 'general', channel: 'both', subject: 'Hi', body: 'Hello all', groupId, memberIds: [patMember.id], contactIds: [], adHocRecipients: [{ name: 'Nobody', email: null, phone: null }] } });
  expectStatus(r, 200, 'send'); assert.equal(r.json.recipientCount, 4, 'deduplicated: pat appears once, + con + adhoc + nobody'); assert.equal(r.json.failureCount, 1); assert.equal(r.json.status, 'Sent'); assert.equal(r.json.category, 'General'); assert.equal(r.json.channel, 'Both');
  assert.equal(sms.length - sBefore, 3);
  const notifId = r.json.id;
  r = await call('GET', `/api/notifications/${notifId}/deliveries`, { token: A }); assert.equal(r.json.length, 4); assert.equal(r.json.filter((d: any) => d.status === 'Failed').length, 1);
  r = await call('GET', '/api/notifications/history', { token: A }); assert.equal(r.json.length, 1); assert.equal(r.json[0].deliveries, null);
  r = await call('GET', '/api/notifications/history', { token: patLinked.token }); expectStatus(r, 403, 'notifications need staff');
  ok('notifications: groups, recipient name/email resolution, de-dup, email+SMS send, delivery log');

  // =========================== meetings ===========================
  r = await call('POST', '/api/meetings', { token: A, body: { title: 'Board', type: 'Bogus', scheduledAtUtc: future, location: 'Zoom' } }); expectStatus(r, 400, 'bad meeting type');
  r = await call('POST', '/api/meetings', { token: A, body: { title: 'Board', type: 'board', scheduledAtUtc: future, location: 'Zoom', agendaText: 'a' } }); expectStatus(r, 200, 'meeting'); const meetingId = r.json.id; assert.equal(r.json.status, 'Scheduled'); assert.deepEqual(r.json.attendees, []);
  r = await call('POST', `/api/meetings/${meetingId}/minutes`, { token: A, body: { minutesText: 'Done', attendees: [{ memberId: patMember.id, name: 'Pat', attended: true }, { memberId: null, name: 'Guest', attended: false }] } }); expectStatus(r, 204, 'minutes');
  r = await call('POST', `/api/meetings/${meetingId}/minutes`, { token: A, body: { minutesText: 'Done v2', attendees: [{ memberId: null, name: 'Only', attended: true }] } }); expectStatus(r, 204, 'minutes replace');
  r = await call('GET', `/api/meetings/${meetingId}`, { token: patLinked.token }); expectStatus(r, 200, 'any signed-in user may read'); assert.equal(r.json.status, 'Completed'); assert.equal(r.json.minutesText, 'Done v2'); assert.equal(r.json.attendees.length, 1);
  r = await call('POST', '/api/meetings', { token: A, body: { title: 'Cancelled', type: 'General', scheduledAtUtc: future, location: 'x' } }); const m2 = r.json.id;
  r = await call('POST', `/api/meetings/${m2}/cancel`, { token: A }); expectStatus(r, 204, 'cancel');
  r = await call('GET', '/api/meetings?status=cancelled', { token: A }); assert.equal(r.json.length, 1);
  r = await call('POST', '/api/meetings', { token: patLinked.token, body: { title: 'x', type: 'General', scheduledAtUtc: future, location: 'x' } }); expectStatus(r, 403, 'member cannot create meeting');
  ok('meetings: create, minutes (replaces attendees), cancel, filters, permissions');

  // =========================== program terms / registration ===========================
  r = await call('GET', '/api/program-terms/levels', { token: patLinked.token }); expectStatus(r, 200, 'levels'); assert.equal(r.json.length, 13); assert.equal(r.json[0].name, 'Prep');
  r = await call('POST', '/api/program-terms/levels', { token: patLinked.token, body: { name: 'x', sortOrder: 99 } }); expectStatus(r, 403, 'member cannot add level');
  r = await call('POST', '/api/program-terms/levels', { token: A, body: { name: 'Adult', sortOrder: 99 } }); const lvl = r.json.id; r = await call('DELETE', `/api/program-terms/levels/${lvl}`, { token: A }); expectStatus(r, 204, 'deactivate level');
  r = await call('GET', '/api/program-terms/levels', { token: A }); assert.equal(r.json.length, 13);
  r = await call('POST', '/api/program-terms', { token: A, body: { name: '2027 Program Year', startDate: '2027-02-01', endDate: '2027-12-01', feePerChild: 100 } }); expectStatus(r, 200, 'term'); const termId = r.json.id; assert.equal(r.json.isOpenForRegistration, true); assert.equal(r.json.registeredChildCount, 0);
  for (const [pos, pct] of [[1, 0], [2, 10], [3, 25]]) { r = await call('POST', '/api/program-terms/discount-tiers', { token: A, body: { childPosition: pos, discountPercent: pct } }); expectStatus(r, 204, 'tier'); }
  r = await call('POST', '/api/program-terms/discount-tiers', { token: A, body: { childPosition: 2, discountPercent: 12.5 } }); expectStatus(r, 204, 'tier upsert');
  r = await call('POST', '/api/program-terms/discount-tiers', { token: A, body: { childPosition: 0, discountPercent: 5 } }); expectStatus(r, 400, 'tier position');
  r = await call('POST', '/api/program-terms/discount-tiers', { token: A, body: { childPosition: 4, discountPercent: 101 } }); expectStatus(r, 400, 'tier percent');
  r = await call('GET', '/api/program-terms/discount-tiers', { token: A }); assert.deepEqual(r.json.map((t: any) => [t.childPosition, t.discountPercent]), [[1, 0], [2, 12.5], [3, 25]]);
  const kids = [{ firstName: 'Young', lastName: 'P', dateOfBirth: '2018-03-03', programGroup: 'Year 1', allergiesOrNotes: null }, { firstName: 'Old', lastName: 'P', dateOfBirth: '2012-01-01', programGroup: 'Year 7', allergiesOrNotes: 'nuts' }, { firstName: 'Mid', lastName: 'P', dateOfBirth: '2015-06-06', programGroup: 'Year 4' }, { firstName: 'Baby', lastName: 'P', dateOfBirth: '2020-01-01', programGroup: 'Prep' }];
  r = await call('POST', '/api/program-registrations/quote', { token: patLinked.token, body: { programTermId: termId, children: kids } }); expectStatus(r, 200, 'quote');
  assert.deepEqual(r.json.lines.map((l: any) => [l.firstName, l.childPositionInFamily, l.discountPercent, l.feeCharged]), [['Old', 1, 0, 100], ['Mid', 2, 12.5, 87.5], ['Young', 3, 25, 75], ['Baby', 4, 25, 75]]);
  assert.equal(r.json.totalAmount, 337.5);
  r = await call('POST', '/api/program-registrations/quote', { token: patLinked.token, body: { programTermId: termId, children: [] } }); expectStatus(r, 400, 'empty quote');
  r = await call('POST', '/api/program-registrations/quote', { body: { programTermId: termId, children: kids } }); expectStatus(r, 401, 'quote needs login');
  r = await call('POST', `/api/program-terms/${termId}/toggle-open`, { token: A }); expectStatus(r, 204, 'close term');
  r = await call('POST', '/api/program-registrations/quote', { token: patLinked.token, body: { programTermId: termId, children: kids } }); expectStatus(r, 400, 'closed term'); assert.match(r.text, /not currently open/);
  r = await call('POST', `/api/program-terms/${termId}/toggle-open`, { token: A });
  r = await call('POST', '/api/program-registrations/create-intent', { token: memberAuth.token, body: { programTermId: termId, children: kids } }); expectStatus(r, 400, 'unlinked login'); assert.match(r.text, /isn't linked/);
  r = await call('POST', '/api/program-registrations/create-intent', { token: patLinked.token, body: { programTermId: termId, children: kids } }); expectStatus(r, 200, 'reg intent'); assert.equal(r.json.totalAmount, 337.5); const batchId = r.json.batchId;
  const regIntent = `pi_test_${intentSeq}`;
  r = await call('GET', '/api/program-registrations/mine', { token: patLinked.token }); assert.equal(r.json.length, 1); assert.equal(r.json[0].status, 'Pending'); assert.equal(r.json[0].children.length, 4); assert.equal(r.json[0].children[0].firstName, 'Old'); assert.equal(r.json[0].householdName, 'Perera'); assert.equal(r.json[0].registeredByName, 'Pat Parent');
  const ebefore = emails.length;
  payload = evt('payment_intent.succeeded', regIntent);
  r = await call('POST', '/api/payments/webhook', { raw: payload, headers: signed(payload) }); expectStatus(r, 200, 'reg webhook');
  r = await call('POST', '/api/payments/webhook', { raw: payload, headers: signed(payload) }); expectStatus(r, 200, 'reg webhook replay');
  r = await call('GET', '/api/program-registrations', { token: A }); assert.equal(r.json[0].status, 'Paid'); assert.ok(r.json[0].paidAtUtc);
  const participants = await query('SELECT * FROM program_participants WHERE householdId = (SELECT householdId FROM members WHERE id = ?)', [patMember.id]);
  assert.equal(participants.length, 1 + 4, 'existing child + 4 new, replay created no duplicates');
  assert.equal(emails.length, ebefore + 1); assert.match(emails[emails.length - 1].subject, /Registration confirmed/);
  r = await call('GET', `/api/program-registrations?termId=${termId}`, { token: A }); assert.equal(r.json.length, 1);
  r = await call('GET', '/api/program-terms', { token: A }); assert.equal(r.json.find((t: any) => t.id === termId).registeredChildCount, 4);
  r = await call('GET', '/api/program-registrations', { token: patLinked.token }); expectStatus(r, 403, 'list is staff-only');
  r = await call('DELETE', `/api/program-terms/discount-tiers/${(await call('GET', '/api/program-terms/discount-tiers', { token: A })).json[2].id}`, { token: A }); expectStatus(r, 204, 'delete tier');
  ok('programs: levels, terms, sibling-discount maths (oldest first, highest tier reused), quote/intent/webhook, no duplicates on replay');

  // =========================== reports ===========================
  r = await call('GET', '/api/reports/funding.csv', { token: A }); expectStatus(r, 200, 'funding csv'); assert.match(r.headers.get('content-disposition')!, /funding-report-\d{8}\.csv/);
  assert.ok(r.text.startsWith('Date,Donor Name,Donor Email,Fund,Project,Amount,Currency,Status,Anonymous,Recurring\n'));
  assert.ok(r.text.includes('Dee Donor,dee@x.org,Hall Fund 2,Hall,25.50,AUD,Succeeded,No,No')); assert.ok(r.text.includes('Anonymous,,Hall Fund 2,Hall,10.00,AUD,Failed,Yes,No')); assert.ok(r.text.trimEnd().endsWith('Total (succeeded only),25.50'));
  r = await call('GET', `/api/reports/funding.csv?fundId=${memberOnlyFund}`, { token: A }); assert.ok(!r.text.includes('Dee Donor'));
  r = await call('GET', '/api/reports/program-registrations.csv', { token: patLinked.token }); expectStatus(r, 403, 'member cannot export');
  r = await call('POST', `/api/admin/users/${patUser.id}/assign-role`, { token: A, body: { role: 'ProgramCoordinator' } });
  r = await call('POST', '/api/auth/login', { body: { email: 'pat@example.org', password: 'N3w-Password!!' } }); const coord = r.json;
  r = await call('GET', '/api/reports/program-registrations.csv', { token: coord.token }); expectStatus(r, 200, 'coordinator csv');
  assert.ok(r.text.includes('Old P,2012-01-01,Year 7,1,100.00,0,100.00,Paid,')); assert.ok(r.text.includes('Mid P,2015-06-06,Year 4,2,100.00,12.5,87.50,Paid,')); assert.ok(r.text.trimEnd().endsWith('Children (paid),4,Total collected,337.50'));
  r = await call('GET', '/api/reports/funding.csv', { token: coord.token }); expectStatus(r, 403, 'coordinator cannot see funding');
  ok('CSV reports (columns, totals, filters, role limits)');

  // =========================== enrolments ===========================
  const C = coord.token;
  r = await call('GET', '/api/enrolments', { token: patLinked.token }); expectStatus(r, 403, 'plain member');
  r = await call('PUT', `/api/enrolments/fees/${termId}`, { token: C, body: { membershipFee: 200, activityFeePerChild: 40, activityFeeMultiChildTotal: 80 } }); expectStatus(r, 200, 'fees');
  r = await call('PUT', '/api/enrolments/fees/9999', { token: C, body: { membershipFee: 1, activityFeePerChild: 1 } }); expectStatus(r, 404, 'fees unknown term');
  r = await call('PUT', `/api/enrolments/fees/${termId}`, { token: C, body: { membershipFee: -1, activityFeePerChild: 1 } }); expectStatus(r, 400, 'negative fee');
  r = await call('GET', `/api/enrolments/fees/${termId}`, { token: C }); assert.deepEqual(r.json, { programTermId: termId, membershipFee: 200, activityFeePerChild: 40, activityFeeMultiChildTotal: 80 });
  r = await call('POST', '/api/enrolments/classes', { token: C, body: { name: 'Prep Dhamma', schoolType: 'Dhamma', sortOrder: 1 } }); expectStatus(r, 200, 'class'); const classId = r.json.id;
  r = await call('POST', '/api/enrolments/classes', { token: C, body: { name: 'Bad', schoolType: 'Other', sortOrder: 1 } }); expectStatus(r, 400, 'bad school type');
  r = await call('POST', '/api/enrolments/classes', { token: C, body: { name: 'Gr1 Sinhala', schoolType: 'Sinhala', sortOrder: 1 } });
  r = await call('GET', '/api/enrolments/classes', { token: C }); assert.deepEqual(r.json.map((c: any) => c.name), ['Prep Dhamma', 'Gr1 Sinhala']);
  r = await call('DELETE', `/api/enrolments/classes/${classId}`, { token: C }); expectStatus(r, 204, 'class remove');

  const child = (n: number, extra: any = {}) => ({ position: n, enrolDhammaSchool: true, enrolSinhalaSchool: false, studentStatus: 'New', givenNames: `Kid${'ABCDE'[n - 1]}`, familyName: 'Silva', dateOfBirth: '2016-04-0' + n, gender: n % 2 ? 'Male' : 'Female', daySchoolName: 'Springvale PS', yearLevel: 'Grade 3', residentialStatus: 'Australian / NZ citizen', residentialStatusOther: 'ignored', hasMedicalCondition: false, medicalCondition: 'ignored', onMedication: false, medicationDetails: 'ignored', consentEvents: true, consentPhotos: false, ...extra });
  const form = (kids: any[], extra: any = {}) => ({ programTermId: termId, status: 'Submitted', householdId: null, contactId: null, guardian1Name: '  Mala Silva ', guardian1Phone: '0411 000 111', guardian1Email: 'mala@x.org', guardian2Name: '', guardian2Phone: '', guardian2Email: '', homeAddress: '5 Road', suburb: 'Springvale', postcode: '3171', emergencyContactName: 'Aunty Rani', emergencyContactMobile: '0422 000 222', emergencyContactRelationship: 'Aunt', emergencyContact2Name: 'Uncle Bob', emergencyContact2Mobile: '0433 000 333', emergencyContact2Relationship: 'Uncle', agreementAccepted: true, agreementName: 'Mala Silva', agreementDate: '2026-11-20', membershipNumber: ' M-1 ', membershipFeePaid: true, membershipFeePaidDate: '2026-11-21', activityFeePaid: false, activityFeePaidDate: '2026-11-22', officeComment: '', children: kids, ...extra });
  r = await call('POST', '/api/enrolments', { token: C, body: form([1, 2, 3, 4, 1].map(n => child(n))) }); expectStatus(r, 400, 'too many');
  r = await call('POST', '/api/enrolments', { token: C, body: form([child(1, { gender: 'Other' })]) }); expectStatus(r, 400, 'bad gender'); assert.match(r.text, /^Child 1: gender/);
  r = await call('POST', '/api/enrolments', { token: C, body: form([child(1, { dateOfBirth: '2999-01-01' })]) }); expectStatus(r, 400, 'future dob');
  r = await call('POST', '/api/enrolments', { token: C, body: form([child(1)], { guardian1Name: ' ' }) }); expectStatus(r, 400, 'no guardian');
  // field rules (the junk a tester typed into a live form must be refused)
  for (const [bad, re, what] of [
    [{ givenNames: '2345235645\\]|[' }, /given name/, 'digits and symbols in a name'],
    [{ familyName: '435343564./;[]' }, /family name/, 'junk family name'],
    [{ yearLevel: 'dufygiuerifjwoirjlfsoi' }, /year level/, 'junk year level'],
    [{ daySchoolName: "3445'[]" }, /day school/, 'junk day school'],
    [{ dateOfBirth: '' }, /date of birth is required/, 'missing date of birth'],
    [{ dateOfBirth: '1990-01-01' }, /aged 1 to 21/, 'adult date of birth'],
    [{ enrolDhammaSchool: false, enrolSinhalaSchool: false }, /tick Dhamma/, 'no school ticked'],
    [{ hasMedicalCondition: true, medicalCondition: '' }, /medical condition/, 'condition not described'],
  ] as [any, RegExp, string][]) { r = await call('POST', '/api/enrolments', { token: C, body: form([child(1, bad)]) }); expectStatus(r, 400, what); assert.match(r.text, re, what); }
  for (const [bad, re, what] of [
    [{ guardian1Name: 'M4la 99' }, /Guardian 1 full name/, 'digits in a parent name'],
    [{ guardian1Phone: 'abc' }, /mobile must be a phone/, 'letters in a phone'],
    [{ guardian1Phone: '' }, /mobile is required/, 'no phone'],
    [{ guardian1Email: 'not-an-email' }, /valid email/, 'bad email'],
    [{ postcode: '31' }, /4 digits/, 'short postcode'],
    [{ suburb: '3171!!' }, /Suburb/, 'junk suburb'],
    [{ emergencyContactName: '' }, /Emergency contact 1 name/, 'no emergency contact'],
    [{ emergencyContact2Name: 'Bob', emergencyContact2Mobile: '' }, /contact 2 mobile is required/, 'contact 2 without a phone'],
  ] as [any, RegExp, string][]) { r = await call('POST', '/api/enrolments', { token: C, body: form([child(1)], bad) }); expectStatus(r, 400, what); assert.match(r.text, re, what); }
  r = await call('POST', '/api/enrolments', { token: C, body: form([child(1), child(1)]) }); expectStatus(r, 400, 'duplicate child'); assert.match(r.text, /entered twice/);
  r = await call('POST', '/api/enrolments', { token: C, body: form([child(1)], { programTermId: 9999 }) }); expectStatus(r, 400, 'bad term'); assert.equal(r.text, 'Choose a valid program year.');
  r = await call('POST', '/api/enrolments', { token: C, body: form([child(1, { enrolSinhalaSchool: true, sinhalaCurrentlyEnrolledElsewhere: true, sinhalaCurrentSchool: 'Other School', sinhalaEverEnrolledElsewhere: false, sinhalaPreviousSchool: 'dropped', hasMedicalCondition: true, medicalCondition: 'Asthma', medicalPlanAttached: true, onMedication: true, medicationDetails: 'Ventolin', residentialStatus: 'Other', residentialStatusOther: 'Visa 485', medicalPlanNotes: 'Puffer 2 puffs if wheezing', childAddress: '9 Other St', childSuburb: 'Dandenong', childPostcode: '3175' }), child(2, { medicalPlanNotes: 'ignored without a condition' })]) }); r.__x = 1;
  expectStatus(r, 200, 'create enrolment'); const e = r.json; const enrolId = e.id;
  assert.equal(e.guardian1Name, 'Mala Silva'); assert.equal(e.guardian2Name, null); assert.match(e.membershipNumber, /^M-\d{4,}$/); assert.equal(e.membershipNumber, 'M-1001', 'first family gets M-1001; typed-in numbers are ignored'); assert.equal(e.membershipFeePaidDate, '2026-11-21'); assert.equal(e.activityFeePaidDate, null, 'paid date cleared when not paid');
  assert.equal(e.membershipFeeDue, 200); assert.equal(e.activityFeeDue, 80); assert.equal(e.children.length, 2);
  const c1 = e.children[0]; assert.equal(c1.sinhalaCurrentSchool, 'Other School'); assert.equal(c1.sinhalaEverEnrolledElsewhere, false); assert.equal(c1.sinhalaPreviousSchool, null); assert.equal(c1.residentialStatusOther, 'Visa 485'); assert.equal(c1.medicalCondition, 'Asthma'); assert.equal(c1.medicalPlanAttached, true); assert.equal(c1.medicationDetails, 'Ventolin');
  assert.equal(c1.medicalPlanNotes, 'Puffer 2 puffs if wheezing'); assert.equal(c1.childAddress, '9 Other St'); assert.equal(c1.childSuburb, 'Dandenong'); assert.equal(c1.childPostcode, '3175');
  assert.equal(e.enrolledBy, 'Pat Parent', 'enrolledBy defaults to the signed-in user');
  assert.equal(e.emergencyContact2Name, 'Uncle Bob'); assert.equal(e.emergencyContact2Mobile, '0433 000 333'); assert.equal(e.emergencyContact2Relationship, 'Uncle');
  const c2 = e.children[1]; assert.equal(c2.medicalPlanNotes, null, 'plan notes dropped without a condition'); assert.equal(c2.childAddress, null); assert.equal(c2.medicalCondition, null); assert.equal(c2.medicationDetails, null); assert.equal(c2.residentialStatusOther, null); assert.equal(c2.sinhalaCurrentlyEnrolledElsewhere, null); assert.equal(c2.dateOfBirth, '2016-04-02');
  r = await call('POST', '/api/enrolments', { token: C, body: form([child(1)], { guardian1Name: 'Jaya Perera', guardian1Email: 'jaya@x.org', status: 'Approved', guardian2Name: 'Nimal Perera', guardian2Phone: '0433 000 666' }) }); const enrol2 = r.json.id; assert.equal(r.json.activityFeeDue, 40);
  r = await call('POST', '/api/enrolments', { token: C, body: form([child(1)], { guardian1Name: 'Withdrawn Fam', guardian1Email: 'w@x.org', status: 'Withdrawn' }) });
  {
    const nums = (await query('SELECT id, membershipNumber FROM program_enrolments ORDER BY id')).map((x: any) => x.membershipNumber);
    assert.deepEqual(nums, ['M-1001', 'M-1002', 'M-1003'], 'each new family gets the next number');
    r = await call('POST', '/api/enrolments', { token: C, body: form([child(1)], { guardian1Name: 'Jaya Perera', guardian1Email: 'JAYA@x.org', membershipNumber: 'M-9999' }) });
    expectStatus(r, 200, 'returning family'); assert.equal(r.json.membershipNumber, 'M-1002', 'returning family (same email) keeps its number, typed-in value ignored');
    await call('DELETE', `/api/enrolments/${r.json.id}`, { token: A });
    const par = await Promise.all([1, 2, 3, 4, 5, 6, 7, 8].map(i => call('POST', '/api/enrolments', { token: C, body: form([child(1), child(2)], { guardian1Name: `Parallel ${"ABCDEFGH"[i - 1]}`, guardian1Email: `par${i}@x.org` }) })));
    assert.deepEqual(par.map(x => x.status), Array(8).fill(200), 'simultaneous saves all succeed (deadlocks are retried)');
    const kc = (await query('SELECT studentCode FROM program_enrolment_children')).map((x: any) => x.studentCode); assert.equal(new Set(kc).size, kc.length, 'student codes unique under parallel saves');
    const all = (await query('SELECT membershipNumber FROM program_enrolments')).map((x: any) => x.membershipNumber);
    assert.equal(new Set(all).size, all.length, 'numbers stay unique when saved at the same time');
    await exec("DELETE FROM program_enrolment_children WHERE programEnrolmentId IN (SELECT id FROM (SELECT id FROM program_enrolments WHERE guardian1Name LIKE 'Parallel %') x)");
    await exec("DELETE FROM program_enrolments WHERE guardian1Name LIKE 'Parallel %'");
  }
  r = await call('GET', '/api/enrolments', { token: C }); expectStatus(r, 200, 'list'); assert.equal(r.json.length, 3); assert.equal(r.json[2].childNames, 'KidA Silva, KidB Silva'); assert.equal(r.json[2].programTermName, '2027 Program Year'); assert.equal(r.json[2].membershipFeePaid, true);
  r = await call('GET', '/api/enrolments?search=kidb', { token: C }); assert.equal(r.json.length, 1);
  r = await call('GET', '/api/enrolments?search=jaya@', { token: C }); assert.equal(r.json.length, 1);
  r = await call('GET', '/api/enrolments?status=Approved', { token: C }); assert.equal(r.json.length, 1);
  r = await call('GET', `/api/enrolments?programTermId=${termId}`, { token: C }); assert.equal(r.json.length, 3);
  r = await call('GET', `/api/enrolments/${enrolId}`, { token: C }); assert.deepEqual(r.json, e);
  r = await call('GET', '/api/enrolments/99999', { token: C }); expectStatus(r, 404, 'missing');
  // update: drop to one child, mark activity fee paid
  const upd = { ...form([child(1, { givenNames: 'Renamed' })], { activityFeePaid: true, activityFeePaidDate: '2026-11-23', status: 'Approved' }), id: enrolId };
  r = await call('PUT', `/api/enrolments/${enrolId}`, { token: C, body: upd }); expectStatus(r, 200, 'update'); assert.equal(r.json.children.length, 1); assert.equal(r.json.children[0].givenNames, 'Renamed'); assert.equal(r.json.activityFeePaid, true); assert.equal(r.json.activityFeePaidDate, '2026-11-23'); assert.equal(r.json.activityFeeDue, 40); assert.equal(r.json.status, 'Approved'); assert.equal(r.json.enrolledBy, e.enrolledBy, 'blank enrolledBy keeps the original on update');
  assert.equal((await query('SELECT id FROM program_enrolment_children WHERE programEnrolmentId = ?', [enrolId])).length, 1, 'old child rows were replaced');
  r = await call('PUT', '/api/enrolments/99999', { token: C, body: upd }); expectStatus(r, 404, 'update missing');
  // restore 2 children for PDFs
  r = await call('PUT', `/api/enrolments/${enrolId}`, { token: C, body: { ...form([child(1, { enrolSinhalaSchool: true, sinhalaCurrentlyEnrolledElsewhere: true, sinhalaCurrentSchool: 'Other School', hasMedicalCondition: true, medicalCondition: 'Asthma', medicalPlanAttached: true }), child(2), child(3), child(4)], { activityFeePaid: true, activityFeePaidDate: '2026-11-23' }) } }); expectStatus(r, 200, 'update 4 kids'); assert.equal(r.json.activityFeeDue, 80);

  r = await call('GET', `/api/enrolments/${enrolId}/pdf`, { token: C }); expectStatus(r, 200, 'enrolment pdf'); assert.equal(r.buf.subarray(0, 4).toString(), '%PDF'); await Bun_writeFile('/tmp/enrol-filled.pdf', r.buf);
  r = await call('GET', '/api/enrolments/blank-form.pdf', { token: C }); expectStatus(r, 200, 'blank pdf'); assert.equal(r.buf.subarray(0, 4).toString(), '%PDF'); await Bun_writeFile('/tmp/enrol-blank.pdf', r.buf);
  r = await call('GET', `/api/enrolments/blank-form.pdf?programTermId=${termId}`, { token: C }); expectStatus(r, 200, 'blank pdf for term');
  const eb = emails.length;
  r = await call('POST', `/api/enrolments/${enrolId}/email`, { token: C, body: { toEmail: '' } }); expectStatus(r, 204, 'email form'); assert.equal(emails[eb].to, 'mala@x.org'); assert.match(emails[eb].subject, /^Daham Pasala enrolment form 2027$/); assert.equal(emails[eb].att.filename, `enrolment-form-${enrolId}.pdf`);
  r = await call('POST', `/api/enrolments/${enrolId}/email`, { token: C, body: { toEmail: 'other@x.org' } }); assert.equal(emails[eb + 1].to, 'other@x.org');
  r = await call('POST', `/api/enrolments/${enrolId}/notify`, { token: C, body: { category: 'General', channel: 'Email', subject: 'Term starts', body: 'See you Sunday' } }); expectStatus(r, 200, 'notify'); assert.equal(r.json.recipientCount, 1);
  r = await call('POST', `/api/enrolments/${enrolId}/notify`, { token: C, body: { category: 'General', channel: 'Email', subject: '', body: 'x' } }); expectStatus(r, 400, 'notify needs subject');
  r = await call('POST', `/api/enrolments/${enrol2}/notify`, { token: C, body: { category: 'General', channel: 'Both', subject: 'S', body: 'B' } }); assert.equal(r.json.recipientCount, 2);
  r = await call('POST', '/api/enrolments/sync-notification-group', { token: C, body: { programTermId: termId } }); expectStatus(r, 200, 'sync'); assert.equal(r.json.groupName, 'Daham Pasala families - 2027 Program Year'); assert.equal(r.json.recipientCount, 3, 'Mala + Jaya + Nimal; withdrawn family excluded');
  const gid = r.json.groupId;
  r = await call('POST', '/api/enrolments/sync-notification-group', { token: C, body: { programTermId: termId } }); assert.equal(r.json.groupId, gid, 'same group reused'); assert.equal(r.json.recipientCount, 3, 'not duplicated');
  r = await call('POST', '/api/enrolments/sync-notification-group', { token: C, body: { programTermId: 999 } }); expectStatus(r, 400, 'sync bad term');
  r = await call('DELETE', `/api/enrolments/${enrol2}`, { token: C }); expectStatus(r, 403, 'coordinator cannot delete');
  r = await call('DELETE', `/api/enrolments/${enrol2}`, { token: A }); expectStatus(r, 204, 'admin deletes');
  r = await call('GET', `/api/enrolments/${enrol2}`, { token: A }); expectStatus(r, 404, 'deleted');
  assert.equal((await query('SELECT id FROM program_enrolment_children WHERE programEnrolmentId = ?', [enrol2])).length, 0, 'children removed with the form');
  ok('enrolments: fees, classes, validation, create/update/delete, search/filter, PDFs (blank + 4-child), email, notify, group sync');

  // =========================== dashboard ===========================
  r = await call('GET', '/api/admin/dashboard', { token: A }); expectStatus(r, 200, 'dashboard');
  assert.equal(r.json.totalRaisedAllTime, 25.5); assert.equal(r.json.totalRaisedThisMonth, 25.5); assert.ok(r.json.activeMembers >= 2); assert.ok(r.json.totalHouseholds >= 1); // enrolment forms now create households too assert.equal(r.json.upcomingEvents, 1); assert.equal(r.json.activeProjects, 1);
  assert.equal(r.json.topFunds[0].name, 'Hall Fund 2'); assert.equal(r.json.topFunds[0].raisedAmount, 25.5);
  r = await call('GET', '/api/admin/donations?from=2020-01-01', { token: A }); assert.equal(r.json.length, 2); assert.equal(r.json[0].donorName === 'Anonymous' || r.json[1].donorName === 'Anonymous', true);
  ok('admin dashboard + donation ledger');

  // =========================== attendance + refreshment roster ===========================
  let term2 = 0, f1: any, asha1: any, dobStr = '';
  {
    const mk = async (name: string, email: string, kids: any[], extra: any = {}) => {
      const x = await call('POST', '/api/enrolments', { token: C, body: form(kids, { guardian1Name: name, guardian1Email: email, ...extra }) });
      expectStatus(x, 200, 'enrol ' + name); return x.json;
    };
    const fam1 = await mk('Att Family One', 'att1@x.org', [child(1, { givenNames: 'Asha', dhammaSchoolClass: 'Prep Dhamma', hasMedicalCondition: true, medicalCondition: 'Peanut allergy', medicalPlanNotes: 'EpiPen in bag' }), child(2, { givenNames: 'Bima' })]);
    const fam2 = await mk('Att Family Two', 'att2@x.org', [child(1, { givenNames: 'Chitra' })], { guardian2Name: 'Pat Parent', guardian2Email: 'pat@example.org' });
    const fam3 = await mk('Att Family Three', 'att3@x.org', [child(1, { givenNames: 'Dilan' })]);
    const wd = await mk('Att Withdrawn', 'attw@x.org', [child(1, { givenNames: 'Gone' })], { status: 'Withdrawn' });
    const codes = [...fam1.children, ...fam2.children, ...fam3.children, ...wd.children].map((k: any) => k.studentCode);
    assert.ok(codes.every((c: string) => /^S-\d+$/.test(c)), 'every child has a code'); assert.equal(new Set(codes).size, codes.length, 'codes unique');
    // editing the form keeps each child's code
    r = await call('PUT', `/api/enrolments/${fam1.id}`, { token: C, body: { ...form(fam1.children.map((k: any) => ({ ...k, dateOfBirth: k.dateOfBirth })), { guardian1Name: 'Att Family One', guardian1Email: 'att1@x.org' }) } });
    expectStatus(r, 200, 'edit keeps codes'); assert.deepEqual(r.json.children.map((k: any) => k.studentCode), fam1.children.map((k: any) => k.studentCode));
    const [asha, bima] = fam1.children.map((k: any) => k.studentCode); const chitra = fam2.children[0].studentCode;

    r = await call('POST', '/api/attendance/scan', { token: patLinked.token, body: { code: asha } }); expectStatus(r, 403, 'member cannot scan');
    r = await call('POST', '/api/attendance/scan', { token: C, body: { code: 'NOPE' } }); expectStatus(r, 404, 'unknown code'); assert.equal(r.json.result, 'Unknown');
    r = await call('POST', '/api/attendance/scan', { token: C, body: { code: '' } }); expectStatus(r, 400, 'blank code');
    r = await call('POST', '/api/attendance/scan', { token: C, body: { code: wd.children[0].studentCode, sessionDate: '2027-02-07' } }); expectStatus(r, 409, 'withdrawn'); assert.equal(r.json.result, 'Withdrawn');
    r = await call('POST', '/api/attendance/scan', { token: C, body: { code: ` ${asha.toLowerCase()} `, sessionDate: '2027-02-07' } });
    expectStatus(r, 200, 'scan'); assert.equal(r.json.result, 'Recorded'); assert.equal(r.json.presentCount, 1); assert.equal(r.json.student.name, 'Asha Silva'); assert.equal(r.json.student.medicalAlert, 'Peanut allergy'); assert.equal(r.json.student.medicalPlanNotes, 'EpiPen in bag'); assert.equal(r.json.student.className, 'Prep Dhamma');
    r = await call('POST', '/api/attendance/scan', { token: C, body: { code: asha, sessionDate: '2027-02-07' } }); assert.equal(r.json.result, 'AlreadyScanned'); assert.equal(r.json.presentCount, 1, 'no double count');
    r = await call('POST', '/api/attendance/scan', { token: C, body: { code: chitra, sessionDate: '2027-02-07' } }); assert.equal(r.json.presentCount, 2);
    r = await call('POST', '/api/attendance/manual', { token: C, body: { studentCode: bima, sessionDate: '2027-02-07', present: true } }); expectStatus(r, 204, 'manual tick');
    r = await call('POST', '/api/attendance/manual', { token: C, body: { studentCode: chitra, sessionDate: '2027-02-07', present: false } }); expectStatus(r, 204, 'manual untick');
    r = await call('GET', `/api/attendance/session?programTermId=${termId}&date=2027-02-07`, { token: C }); expectStatus(r, 200, 'session');
    const byName = Object.fromEntries(r.json.children.map((k: any) => [k.name.split(' ')[0], k]));
    assert.equal(byName.Asha.present, true); assert.equal(byName.Asha.method, 'Scan'); assert.equal(byName.Bima.method, 'Manual'); assert.equal(byName.Chitra.present, false); assert.equal(byName.Dilan.present, false); assert.ok(!byName.Gone, 'withdrawn child not listed');
    assert.equal(r.json.presentCount, 2);
    r = await call('POST', '/api/attendance/scan', { token: C, body: { code: asha, sessionDate: '2027-02-14' } }); assert.equal(r.json.presentCount, 1, 'a new day starts at one');
    r = await call('GET', `/api/attendance/sessions?programTermId=${termId}`, { token: C }); assert.deepEqual(r.json.map((s: any) => [s.sessionDate, s.present]), [['2027-02-14', 1], ['2027-02-07', 2]]);
    r = await call('GET', `/api/attendance/report.csv?programTermId=${termId}`, { token: C }); expectStatus(r, 200, 'csv'); assert.match(r.text, /Student code,Name,Class,Family,2027-02-07,2027-02-14,Days present,Sessions held/); assert.match(r.text, new RegExp(`${asha},Asha Silva,Prep Dhamma,Att Family One,\\d\\d:\\d\\d - ,\\d\\d:\\d\\d - ,2,2`));
    // pick-up (time out)
    r = await call('POST', '/api/attendance/scan', { token: C, body: { code: asha, sessionDate: '2027-02-07', mode: 'out' } }); expectStatus(r, 200, 'pickup'); assert.equal(r.json.result, 'PickedUp'); assert.ok(r.json.scannedOutAtUtc && r.json.scannedAtUtc);
    r = await call('POST', '/api/attendance/scan', { token: C, body: { code: asha, sessionDate: '2027-02-07', mode: 'out' } }); assert.equal(r.json.result, 'AlreadyOut');
    r = await call('POST', '/api/attendance/scan', { token: C, body: { code: chitra, sessionDate: '2027-02-07', mode: 'out' } }); expectStatus(r, 409, 'out without in'); assert.equal(r.json.result, 'NotCheckedIn');
    r = await call('GET', `/api/attendance/session?programTermId=${termId}&date=2027-02-07`, { token: C }); assert.ok(r.json.children.find((c: any) => c.studentCode === asha).scannedOutAtUtc, 'out shown in list'); assert.equal(r.json.children.find((c: any) => c.studentCode === bima).scannedOutAtUtc, null);
    r = await call('POST', '/api/attendance/manual-out', { token: C, body: { studentCode: bima, sessionDate: '2027-02-07', out: true } }); expectStatus(r, 204, 'manual out');
    r = await call('POST', '/api/attendance/manual-out', { token: C, body: { studentCode: bima, sessionDate: '2027-02-07', out: false } }); expectStatus(r, 204, 'undo out');
    r = await call('POST', '/api/attendance/manual-out', { token: C, body: { studentCode: chitra, sessionDate: '2027-02-07', out: true } }); expectStatus(r, 409, 'manual out needs check-in');
    r = await call('GET', `/api/attendance/report.csv?programTermId=${termId}&tz=Australia/Sydney`, { token: C }); assert.match(r.text, new RegExp(`${asha},Asha Silva,Prep Dhamma,Att Family One,\\d\\d:\\d\\d - \\d\\d:\\d\\d,`), 'csv has in - out');
    r = await call('GET', `/api/attendance/cards.pdf?programTermId=${termId}`, { token: C }); expectStatus(r, 200, 'cards'); assert.match(r.headers.get('content-type') ?? '', /pdf/); assert.ok(r.buf.subarray(0, 4).toString() === '%PDF', 'cards is a PDF');
    r = await call('GET', `/api/attendance/cards.pdf?programTermId=${termId}&enrolmentId=${fam1.id}`, { token: C }); expectStatus(r, 200, 'family cards');
    ok('attendance: codes, scan, repeat scan, manual, withdrawn/unknown, day sessions, CSV, barcode card PDF, permissions');

    // ---- refreshment roster ----
    r = await call('POST', '/api/refreshments/generate', { token: patLinked.token, body: { programTermId: termId } }); expectStatus(r, 403, 'member cannot generate');
    r = await call('POST', '/api/refreshments/generate', { token: C, body: { programTermId: termId, weekday: 0, startDate: '2027-02-07', endDate: '2027-03-07', skipDates: ['2027-02-21'] } });
    expectStatus(r, 200, 'generate'); assert.equal(r.json.added, 4, 'Sundays 7, 14, 28 Feb and 7 Mar (21 Feb skipped)');
    const rows = r.json.rows; assert.deepEqual(rows.map((x: any) => x.sessionDate), ['2027-02-07', '2027-02-14', '2027-02-28', '2027-03-07']);
    const fams = rows.map((x: any) => x.enrolmentId); assert.ok(fams.every((f: number, i: number) => i === 0 || f !== fams[i - 1]), 'never the same family in two consecutive weeks');
    const turnCount = (list: number[]) => list.reduce((m: any, f) => ({ ...m, [f]: (m[f] ?? 0) + 1 }), {});
    r = await call('POST', '/api/refreshments/generate', { token: C, body: { programTermId: termId, weekday: 0, startDate: '2027-02-07', endDate: '2027-03-07', skipDates: ['2027-02-21'] } }); assert.equal(r.json.added, 0, 'running again adds nothing');
    r = await call('POST', '/api/refreshments/generate', { token: C, body: { programTermId: termId, weekday: 0, startDate: '2027-02-07', endDate: '2027-03-07', familiesPerWeek: 2 } }); assert.ok(r.json.added >= 5, 'second family per week added');
    const perDate = turnCount(r.json.rows.map((x: any) => x.sessionDate)); assert.ok(Object.values(perDate).every((n: any) => n === 2), 'two families every listed week');
    for (const d of Object.keys(perDate)) { const fs = r.json.rows.filter((x: any) => x.sessionDate === d).map((x: any) => x.enrolmentId); assert.equal(new Set(fs).size, 2, 'two different families on the same day'); }
    r = await call('GET', `/api/refreshments?programTermId=${termId}`, { token: C }); const all = r.json; assert.ok(all[0].familyName && all[0].children, 'family name and children shown');
    const first = all.find((x: any) => x.sessionDate === '2027-02-07'), second = all.find((x: any) => x.sessionDate === '2027-02-14');
    r = await call('POST', `/api/refreshments/${first.id}/swap`, { token: C, body: { withId: second.id } }); expectStatus(r, 200, 'swap');
    const after = r.json; assert.equal(after.find((x: any) => x.id === first.id).enrolmentId, second.enrolmentId); assert.equal(after.find((x: any) => x.id === second.id).enrolmentId, first.enrolmentId);
    r = await call('PUT', `/api/refreshments/${first.id}`, { token: C, body: { enrolmentId: fam2.id, status: 'Confirmed', notes: 'Bring fruit' } }); expectStatus(r, 200, 'edit row'); assert.equal(r.json.status, 'Confirmed'); assert.equal(r.json.familyName, 'Att Family Two');
    r = await call('PUT', `/api/refreshments/${first.id}`, { token: C, body: { status: 'Bogus' } }); expectStatus(r, 400, 'bad status');
    r = await call('PUT', `/api/refreshments/${first.id}`, { token: C, body: { enrolmentId: 999999 } }); expectStatus(r, 400, 'family must be enrolled');
    const em0 = emails.length;
    r = await call('POST', `/api/refreshments/${first.id}/remind`, { token: C, body: {} }); expectStatus(r, 200, 'remind');
    assert.equal(emails.length, em0 + 2, 'both guardians emailed'); assert.match(emails[em0].subject, /Refreshment duty on/); assert.match(emails[em0].html, /Bring fruit/);
    r = await call('GET', `/api/refreshments?programTermId=${termId}`, { token: C }); assert.ok(r.json.find((x: any) => x.id === first.id).reminderSentAtUtc, 'reminder time recorded');
    r = await call('GET', '/api/refreshments/mine', { token: coord.token }); expectStatus(r, 200, 'mine'); assert.ok(r.json.some((x: any) => x.id === first.id), 'parent sees own duty date (matched by email)');
    r = await call('GET', '/api/refreshments/mine', { token: A }); assert.equal(r.json.length, 0, 'other users see none');
    r = await call('POST', '/api/refreshments/remind-upcoming', { token: C, body: { programTermId: termId, days: 30 } }); expectStatus(r, 200, 'remind upcoming'); assert.ok(typeof r.json.sent === 'number');
    r = await call('POST', '/api/refreshments', { token: C, body: { programTermId: termId, sessionDate: '2027-04-04', enrolmentId: fam3.id } }); expectStatus(r, 200, 'manual row'); const manualId = r.json.id;
    r = await call('DELETE', `/api/refreshments/${manualId}`, { token: C }); expectStatus(r, 204, 'delete row');
    ok('refreshment roster: fair rotation, skip dates, idempotent, two per week, swap, edit, reminders, parent view, permissions');
    {
    r = await call('POST', '/api/program-terms', { token: A, body: { name: '2028 Program Year', startDate: '2028-02-01', endDate: '2028-12-01', feePerChild: 100 } }); expectStatus(r, 200, 'next year'); term2 = r.json.id;
    r = await call('GET', `/api/enrolments/${fam1.id}`, { token: C }); f1 = r.json; asha1 = f1.children.find((c: any) => c.studentCode === asha); assert.ok(asha1, 'asha in family one');
    const q = (g: string, f: string, d: string | null, t: number) => `/api/enrolments/returning?givenNames=${encodeURIComponent(g)}&familyName=${encodeURIComponent(f)}&dateOfBirth=${d ?? ''}&programTermId=${t}`;
    dobStr = String(asha1.dateOfBirth).slice(0, 10);
    r = await call('GET', q(asha1.givenNames, asha1.familyName, dobStr, term2), { token: C }); expectStatus(r, 200, 'lookup'); assert.equal(r.json.found, true); assert.equal(r.json.studentCode, asha);
    r = await call('GET', q(asha1.givenNames.toUpperCase(), ` ${asha1.familyName} `, dobStr, term2), { token: C }); assert.equal(r.json.studentCode, asha, 'case and spaces do not matter');
    r = await call('GET', q(asha1.givenNames, asha1.familyName, '2001-01-01', term2), { token: C }); assert.equal(r.json.found, false, 'different date of birth is a different child');
    r = await call('GET', q('Nobody', 'Here', dobStr, term2), { token: C }); assert.equal(r.json.found, false);
    r = await call('GET', q(asha1.givenNames, asha1.familyName, null, term2), { token: C }); assert.equal(r.json.found, false, 'no date of birth, no match');
    r = await call('GET', q(asha1.givenNames, asha1.familyName, dobStr, term2), { token: patLinked.token }); expectStatus(r, 403, 'staff only');

    // keying a returning child into next year's form keeps the code; a new child gets a new one
    const fresh = { ...f1, id: undefined, programTermId: term2, status: 'Draft', children: [
      { ...asha1, id: undefined, studentCode: undefined, studentStatus: '' },
      { givenNames: 'Newcomer', familyName: 'Silva', dateOfBirth: '2019-05-05', enrolDhammaSchool: true } ] };
    r = await call('POST', '/api/enrolments', { token: C, body: fresh }); expectStatus(r, 200, 'enrol for next year'); const e2 = r.json;
    assert.equal(e2.children[0].studentCode, asha, 'returning child keeps their code'); assert.notEqual(e2.children[1].studentCode, asha); assert.match(e2.children[1].studentCode, /^S-\d+$/);
    assert.equal(e2.membershipNumber, f1.membershipNumber, 'family keeps its membership number');
    r = await call('POST', `/api/enrolments/${e2.id}/renew`, { token: C, body: { programTermId: term2 } }); expectStatus(r, 400, 'cannot renew into the same year');
    await call('DELETE', `/api/enrolments/${e2.id}`, { token: A });

    // renew button
    r = await call('POST', `/api/enrolments/${fam1.id}/renew`, { token: patLinked.token, body: { programTermId: term2 } }); expectStatus(r, 403, 'staff only');
    r = await call('POST', `/api/enrolments/${fam1.id}/renew`, { token: C, body: { programTermId: 999999 } }); expectStatus(r, 400, 'unknown year');
    r = await call('POST', `/api/enrolments/${fam1.id}/renew`, { token: C, body: { programTermId: term2 } }); expectStatus(r, 200, 'renew'); const rn = r.json;
    assert.equal(rn.programTermId, term2); assert.equal(rn.status, 'Draft'); assert.equal(rn.membershipNumber, f1.membershipNumber);
    assert.deepEqual(rn.children.map((c: any) => c.studentCode), f1.children.map((c: any) => c.studentCode), 'every child keeps their student code');
    assert.ok(rn.children.every((c: any) => c.studentStatus === 'Existing'), 'marked as existing students');
    assert.equal(rn.agreementAccepted, false); assert.equal(rn.membershipFeePaid, false); assert.equal(rn.activityFeePaid, false);
    assert.equal(rn.guardian1Name, f1.guardian1Name); assert.equal(rn.guardian1Email, f1.guardian1Email);
    assert.equal(rn.children[0].givenNames, f1.children[0].givenNames); assert.equal(rn.children[0].medicalPlanNotes ?? null, f1.children[0].medicalPlanNotes ?? null);
    r = await call('POST', `/api/enrolments/${fam1.id}/renew`, { token: C, body: { programTermId: term2 } }); expectStatus(r, 409, 'already renewed'); assert.equal(r.json.existingId, rn.id);
    r = await call('GET', `/api/enrolments/${fam1.id}`, { token: C }); assert.equal(r.json.programTermId, f1.programTermId, 'last year untouched');
    // the same barcode now scans into the new year
    r = await call('POST', '/api/attendance/scan', { token: C, body: { code: asha, sessionDate: '2028-03-05' } }); expectStatus(r, 200, 'old card scans'); assert.equal(r.json.result, 'Recorded');
    r = await call('GET', `/api/attendance/session?programTermId=${term2}&date=2028-03-05`, { token: C }); assert.equal(r.json.presentCount, 1, 'recorded under the new year');
    await call('DELETE', `/api/enrolments/${rn.id}`, { token: A });
    }
    ok('returning students: matched by name + date of birth, student code and membership number carried to next year, renew copies the family, old cards still scan');

    // ---- class-wise attendance reports, card reprint, QR poster
    {
      r = await call('GET', `/api/attendance/session?programTermId=${termId}&date=2027-02-07`, { token: C }); assert.ok(r.json.classes.includes('Prep Dhamma')); assert.ok(r.json.classes.includes('No class assigned'));
      r = await call('GET', `/api/attendance/session?programTermId=${termId}&date=2027-02-07&className=${encodeURIComponent('Prep Dhamma')}`, { token: C }); assert.equal(r.json.total, 1); assert.equal(r.json.children[0].studentCode, asha);
      r = await call('GET', `/api/attendance/class-report?programTermId=${termId}&format=csv&tz=Australia/Sydney`, { token: C }); expectStatus(r, 200, 'class csv');
      assert.match(r.text, /Program year,Class,Student code,Name,Year level,Family,2027-02-07,2027-02-14,Days present,Class days,Attendance %/); assert.match(r.text, new RegExp(`2027 Program Year,Prep Dhamma,${asha},Asha Silva,.*Att Family One,\\d\\d:\\d\\d - \\d\\d:\\d\\d,\\d\\d:\\d\\d - ,2,2,100`));
      assert.match(r.text, /No class assigned/);
      r = await call('GET', `/api/attendance/class-report?programTermId=${termId}&format=csv&className=${encodeURIComponent('Prep Dhamma')}`, { token: C }); assert.equal(r.text.trim().split(/\r?\n/).length, 2, 'one class = header + 1 student');
      r = await call('GET', `/api/attendance/class-report?programTermId=${termId}&format=csv&from=2027-02-10`, { token: C }); assert.doesNotMatch(r.text, /2027-02-07/); assert.match(r.text, /2027-02-14/);
      r = await call('GET', `/api/attendance/class-report?programTermId=${termId}&format=tsv`, { token: C }); expectStatus(r, 200, 'tsv'); assert.match(r.text.split('\n')[0], /Program year\tClass\tStudent code/); assert.ok(!r.text.includes('"'), 'tsv has no csv quoting');
      r = await call('GET', `/api/attendance/class-report?programTermId=${termId}&format=pdf`, { token: C }); expectStatus(r, 200, 'class pdf'); assert.ok(r.buf.subarray(0, 4).toString() === '%PDF');
      r = await call('GET', `/api/attendance/class-report?programTermId=${termId}&format=xls`, { token: C }); expectStatus(r, 400, 'bad format');
      r = await call('GET', `/api/attendance/class-report?programTermId=${termId}&format=csv&className=Nope`, { token: C }); expectStatus(r, 404, 'unknown class');
      r = await call('GET', `/api/attendance/class-report?programTermId=${termId}&format=csv`, { token: patLinked.token }); expectStatus(r, 403, 'staff only');
      r = await call('GET', `/api/attendance/cards.pdf?studentCode=${asha}`, { token: C }); expectStatus(r, 200, 'reprint one card'); assert.ok(r.buf.subarray(0, 4).toString() === '%PDF');
      r = await call('GET', '/api/attendance/cards.pdf?studentCode=S-999999', { token: C }); expectStatus(r, 404, 'unknown card');
      r = await call('GET', '/api/enrolments/qr-poster.pdf?url=https://example.org/enrol', { token: C }); expectStatus(r, 200, 'poster'); assert.ok(r.buf.subarray(0, 4).toString() === '%PDF');
      r = await call('GET', '/api/enrolments/qr-poster.pdf?url=javascript:alert(1)', { token: C }); expectStatus(r, 400, 'bad poster url');
      r = await call('GET', '/api/enrolments/qr-poster.pdf?url=https://example.org/enrol', { token: patLinked.token }); expectStatus(r, 403, 'staff only poster');
    }
    ok('class-wise attendance: class lists, CSV / TSV (Google Sheets) / PDF reports, date range, lost-card reprint, QR poster');

    // ---- parents enrol, add a child and renew themselves
    {
      r = await call('POST', '/api/auth/register', { body: { fullName: 'Att One Parent', email: 'att1@x.org', password: 'Str0ng-Password!', phone: '0411' } }); const par = r.json; expectStatus(r, 200, 'parent signs up');
      r = await call('POST', '/api/auth/register', { body: { fullName: 'Other Parent', email: 'other@x.org', password: 'Str0ng-Password!', phone: '0412' } }); const oth = r.json;
      r = await call('GET', '/api/enrolments', { token: par.token }); expectStatus(r, 403, 'parents cannot use the staff list');
      r = await call('GET', '/api/my-enrolments', { token: par.token }); expectStatus(r, 200, 'mine'); assert.ok(r.json.some((x: any) => x.id === fam1.id)); assert.ok(r.json.every((x: any) => !('officeComment' in x)), 'office comment hidden');
      r = await call('GET', '/api/my-enrolments', { token: oth.token }); assert.equal(r.json.length, 0, 'other parent sees nothing');
      r = await call('GET', '/api/my-enrolments/terms', { token: par.token }); assert.ok(r.json.some((t: any) => t.id === term2));
      r = await call('GET', '/api/my-enrolments'); expectStatus(r, 401, 'sign-in needed');

      // add a child later: existing codes and classes kept, goes back for approval, fees untouched
      const mine = (await call('GET', '/api/my-enrolments', { token: par.token })).json.find((x: any) => x.id === fam1.id);
      const body = { ...mine, agreementAccepted: true, agreementName: 'Att One Parent', children: [...mine.children, { givenNames: 'Late', familyName: 'Silva', dateOfBirth: '2020-01-02', enrolDhammaSchool: true }] };
      r = await call('PUT', `/api/my-enrolments/${fam1.id}`, { token: par.token, body: { ...body, agreementAccepted: false } }); expectStatus(r, 400, 'agreement needed');
      r = await call('PUT', `/api/my-enrolments/${fam1.id}`, { token: par.token, body }); expectStatus(r, 200, 'add a child'); assert.equal(r.json.children.length, 3); assert.equal(r.json.status, 'Submitted');
      assert.deepEqual(r.json.children.slice(0, 2).map((c: any) => c.studentCode), [asha, bima], 'existing students keep their codes'); assert.match(r.json.children[2].studentCode, /^S-\d+$/); assert.equal(r.json.children[2].studentStatus, 'New');
      assert.equal(r.json.children[0].dhammaSchoolClass, 'Prep Dhamma', 'class kept (office-only)'); assert.equal(r.json.membershipNumber, f1.membershipNumber);
      r = await call('PUT', `/api/my-enrolments/${fam1.id}`, { token: oth.token, body }); expectStatus(r, 404, 'not their family');
      r = await call('PUT', `/api/my-enrolments/${fam1.id}`, { token: par.token, body: { ...body, children: [...body.children, ...body.children, ...body.children] } }); expectStatus(r, 400, 'max four');

      // renew for next year
      r = await call('POST', `/api/my-enrolments/${fam1.id}/renew`, { token: oth.token, body: { programTermId: term2 } }); expectStatus(r, 404, 'cannot renew someone else');
      r = await call('POST', `/api/my-enrolments/${fam1.id}/renew`, { token: par.token, body: { programTermId: 999999 } }); expectStatus(r, 400, 'unknown year');
      r = await call('POST', `/api/my-enrolments/${fam1.id}/renew`, { token: par.token, body: { programTermId: term2 } }); expectStatus(r, 200, 'parent renews'); const prn = r.json;
      assert.equal(prn.status, 'Draft'); assert.equal(prn.membershipNumber, f1.membershipNumber); assert.equal(prn.children.length, 3); assert.equal(prn.agreementAccepted, false);
      r = await call('POST', `/api/my-enrolments/${fam1.id}/renew`, { token: par.token, body: { programTermId: term2 } }); expectStatus(r, 409, 'already renewed');
      r = await call('PUT', `/api/my-enrolments/${prn.id}`, { token: par.token, body: { ...prn, agreementAccepted: true, agreementName: 'Att One Parent' } }); expectStatus(r, 200, 'submit renewal'); assert.equal(r.json.status, 'Submitted');
      assert.deepEqual(r.json.children.map((c: any) => c.studentCode), prn.children.map((c: any) => c.studentCode));

      // a brand-new family enrols from the QR page; a stranger cannot take over another child's code
      const fresh = { programTermId: term2, guardian1Name: 'Other Parent', guardian1Phone: '0412 000 444', guardian1Email: 'other@x.org', homeAddress: '1 St', emergencyContactName: 'Gran', emergencyContactMobile: '0433 000 555', emergencyContactRelationship: 'Gran',
        agreementAccepted: true, agreementName: 'Other Parent', officeComment: 'hack', lifeMembershipNumber: 'hack', membershipFeePaid: true, enrolledBy: 'hack',
        children: [{ givenNames: asha1.givenNames, familyName: asha1.familyName, dateOfBirth: dobStr, enrolDhammaSchool: true, dhammaSchoolClass: 'Hack class' }] };
      // an adult can register alone (no children), and Guardian 2 may live at another address
      r = await call('POST', '/api/enrolments', { token: C, body: form([], { guardian1Name: 'Solo Adult', guardian1Email: 'solo@x.org' }) }); expectStatus(r, 200, 'adult registering alone');
      assert.equal(r.json.enrolmentType, 'Individual'); assert.equal(r.json.children.length, 0); assert.ok(r.json.membershipNumber, 'gets its own membership number');
      r = await call('POST', '/api/enrolments', { token: C, body: form([child(1)], { guardian1Name: 'Split Home', guardian1Email: 'split@x.org', guardian2Name: 'Other Home', guardiansSameAddress: false, guardian2Address: '9 Other Road', guardian2Suburb: 'Dandenong', guardian2Postcode: '3175' }) }); expectStatus(r, 200, 'guardians at two addresses');
      assert.equal(r.json.guardiansSameAddress, false); assert.equal(r.json.guardian2Suburb, 'Dandenong'); assert.equal(r.json.enrolmentType, 'Family');
      r = await call('POST', '/api/enrolments', { token: C, body: form([child(1)], { guardian1Name: 'Split Two', guardian1Email: 'split2@x.org', guardiansSameAddress: false, guardian2Address: '', guardian2Postcode: '31' }) }); expectStatus(r, 400, 'guardian 2 address needs checking');
      r = await call('POST', '/api/enrolments', { token: C, body: form([child(1)], { guardian1Name: 'Same Home', guardian1Email: 'same@x.org', guardiansSameAddress: true, guardian2Address: 'ignored' }) }); expectStatus(r, 200, 'same address'); assert.equal(r.json.guardian2Address, null, 'a stored second address is dropped when the same address is ticked');
      // the old database's life members are uploaded by an administrator; a parent's sign-in email is matched on enrolling
      r = await call('POST', '/api/enrolments/life-members/import', { token: A, body: { rows: [] } }); expectStatus(r, 400, 'empty import');
      r = await call('POST', '/api/enrolments/life-members/import', { token: oth.token, body: { rows: [{ number: 'L-0099', email: 'other@x.org' }] } }); expectStatus(r, 403, 'parents cannot import');
      r = await call('POST', '/api/enrolments/life-members/import', { token: A, body: { rows: [{ number: 'L-0099', name: 'Other Parent', email: ' Other@X.org ' }, { number: 'L-0100', name: 'Someone Else', email: 'someone@x.org' }, { number: 'L-0100' }, { name: 'no number' }] } });
      expectStatus(r, 200, 'import life members'); assert.equal(r.json.imported, 2); assert.equal(r.json.skipped, 2);
      r = await call('POST', '/api/enrolments/life-members/import', { token: A, body: { rows: [{ number: 'L-0100', name: 'Someone Else', email: 'someone@x.org' }] } }); assert.equal(r.json.added, 0, 're-import updates, never duplicates');
      r = await call('GET', '/api/enrolments/life-members/lookup?email=OTHER@x.org', { token: C }); assert.equal(r.json.found, true); assert.equal(r.json.lifeMemberNumber, 'L-0099');
      r = await call('GET', '/api/enrolments/life-members/lookup?email=nobody@x.org', { token: C }); assert.equal(r.json.found, false);
      r = await call('GET', '/api/enrolments/life-members?search=0100', { token: C }); assert.equal(r.json.total, 2); assert.equal(r.json.rows.length, 1);
      r = await call('POST', '/api/my-enrolments', { token: oth.token, body: { ...fresh, programTermId: 999999 } }); expectStatus(r, 400, 'year must be open');
      r = await call('POST', '/api/my-enrolments', { token: oth.token, body: { ...fresh, agreementAccepted: false } }); expectStatus(r, 400, 'agreement');
      r = await call('POST', '/api/my-enrolments', { token: oth.token, body: fresh }); expectStatus(r, 200, 'parent enrols'); const nw = r.json;
      assert.equal(nw.status, 'Submitted'); assert.equal(nw.guardian1Email, 'other@x.org', 'the typed Guardian 1 email is kept'); assert.equal(nw.enrolledBy, 'Parent (online)'); assert.equal(nw.membershipFeePaid, false);
      assert.notEqual(nw.children[0].studentCode, asha, "another family's code cannot be claimed"); assert.equal(nw.children[0].dhammaSchoolClass, null, 'parents cannot pick classes'); assert.notEqual(nw.membershipNumber, f1.membershipNumber);
      r = await call('GET', `/api/enrolments/${nw.id}`, { token: C }); assert.equal(r.json.officeComment, null, 'office comment not settable by a parent');
      r = await call('POST', '/api/my-enrolments', { token: oth.token, body: fresh }); expectStatus(r, 409, 'one enrolment per year');
      // one login registers two people separately: blank typed emails, two membership numbers
      r = await call('POST', '/api/my-enrolments', { token: oth.token, body: { ...fresh, guardian1Email: '' } }); expectStatus(r, 400, 'Guardian 1 email is typed');
      r = await call('POST', '/api/my-enrolments', { token: oth.token, body: { ...fresh, guardian1Email: 'x@x.org', guardian2Email: 'X@x.org', guardian2Name: 'Same Mail' } }); expectStatus(r, 400, 'guardians need different emails');
      r = await call('POST', '/api/my-enrolments', { token: oth.token, body: { ...fresh, guardian1Name: 'Partner Person', guardian1Email: 'partner.solo@x.org', children: [] } }); expectStatus(r, 409, 'same mobile number means the same person');
      r = await call('POST', '/api/my-enrolments', { token: oth.token, body: { ...fresh, guardian1Name: 'Partner Person', guardian1Email: 'partner.solo@x.org', guardian1Phone: '0412 777 111', children: [] } }); expectStatus(r, 200, 'second person on the same login');
      { const solo = r.json; assert.equal(solo.enrolmentType, 'Individual'); assert.notEqual(solo.membershipNumber, nw.membershipNumber, 'separate membership number');
        r = await call('GET', '/api/my-enrolments', { token: oth.token }); assert.ok(r.json.find((x: any) => x.id === solo.id), 'creator sees both forms'); assert.ok(r.json.find((x: any) => x.id === nw.id));
        r = await call('PUT', `/api/my-enrolments/${solo.id}`, { token: oth.token, body: { ...solo, guardian1Phone: '0412 000 555' } }); expectStatus(r, 200, 'creator can edit it'); }
      // household, login link and finance follow the enrolment form
      r = await call('GET', '/api/members/households', { token: A }); expectStatus(r, 200, 'households'); assert.ok(r.json.some((x: any) => /Person/.test(x.householdName)), 'a household was created for the form');
      r = await call('GET', '/api/admin/signups', { token: A }); expectStatus(r, 200, 'registered logins list'); assert.ok(r.json.length >= 1 && r.json.every((x: any) => typeof x.enrolmentCount === 'number'));
      { const incomeCount = async () => ((await call('GET', '/api/finance/income', { token: A })).json as any[]).length; const before = await incomeCount();
        r = await call('GET', '/api/enrolments?search=partner', { token: A }); const row = r.json[0]; assert.ok(row, 'staff can find the form');
        r = await call('PUT', `/api/enrolments/fees/${row.programTermId}`, { token: A, body: { membershipFee: 200, activityFeePerChild: 40, activityFeeMultiChildTotal: 80 } }); expectStatus(r, 200, 'fees for this year');
        r = await call('GET', `/api/enrolments/${row.id}`, { token: A }); const full = r.json;
        r = await call('PUT', `/api/enrolments/${row.id}`, { token: A, body: { ...full, status: 'Approved', membershipFeePaid: true, membershipFeePaidDate: '2026-12-20' } }); expectStatus(r, 200, 'staff mark membership paid');const after = await incomeCount(); assert.equal(after, before + 1, 'membership fee appears in Finance income');
        r = await call('PUT', `/api/enrolments/${row.id}`, { token: A, body: { ...full, status: 'Approved', membershipFeePaid: true, membershipFeePaidDate: '2026-12-20' } }); expectStatus(r, 200, 'saving again');
        assert.equal(await incomeCount(), after, 'no duplicate income entry on a second save');
        r = await call('PUT', `/api/enrolments/${row.id}`, { token: A, body: { ...full, membershipFeePaid: false } }); expectStatus(r, 200, 'un-ticking');
        assert.equal(await incomeCount(), before, 'un-ticking removes the income entry'); }
      // life members: the old membership number is entered by staff only; blank for everyone else
      assert.equal(nw.lifeMembershipNumber, 'L-0099', 'matched from the uploaded life members, not from what the parent sent'); assert.equal(nw.memberType, 'Life member');
      r = await call('GET', `/api/enrolments/${nw.id}`, { token: C }); const lm = r.json; lm.lifeMembershipNumber = ' L-0042 ';
      r = await call('PUT', `/api/enrolments/${nw.id}`, { token: C, body: lm }); expectStatus(r, 200, 'staff set the life member number'); assert.equal(r.json.lifeMembershipNumber, 'L-0042');
      r = await call('GET', '/api/my-enrolments', { token: oth.token }); assert.equal(r.json.find((x: any) => x.id === nw.id).lifeMembershipNumber, 'L-0042', 'parent sees it');
      { const mine = r.json.find((x: any) => x.id === nw.id);
        r = await call('PUT', `/api/my-enrolments/${nw.id}`, { token: oth.token, body: { ...mine, lifeMembershipNumber: 'hack2' } }); expectStatus(r, 200, 'parent edits their form');
        assert.equal(r.json.lifeMembershipNumber, 'L-0042', 'a parent edit cannot change it'); }
      r = await call('GET', `/api/enrolments/${nw.id}/pdf`, { token: C }); expectStatus(r, 200, 'life member pdf'); await Bun_writeFile('/tmp/enrol-life.pdf', r.buf);
      lm.lifeMembershipNumber = ''; r = await call('PUT', `/api/enrolments/${nw.id}`, { token: C, body: lm }); assert.equal(r.json.lifeMembershipNumber, null, 'blank clears it'); assert.equal(r.json.memberType, 'Member', 'clearing the life number leaves a household member, because the form now has a household');
      lm.memberType = 'Member'; r = await call('PUT', `/api/enrolments/${nw.id}`, { token: C, body: lm }); assert.equal(r.json.memberType, 'Member', 'staff can mark a member');
      // ---- the parent pays the enrolment fees online
      {
        r = await call('PUT', `/api/enrolments/fees/${term2}`, { token: C, body: { membershipFee: 200, activityFeePerChild: 40, activityFeeMultiChildTotal: 80 } }); expectStatus(r, 200, 'fees for the new year');
        r = await call('GET', '/api/my-enrolments/pay-config', { token: oth.token }); assert.equal(r.json.onlinePaymentAvailable, true);
        r = await call('POST', `/api/my-enrolments/${nw.id}/pay`); expectStatus(r, 401, 'sign-in needed to pay');
        r = await call('POST', `/api/my-enrolments/${nw.id}/pay`, { token: par.token }); expectStatus(r, 404, "cannot pay for another family's form");
        r = await call('POST', `/api/my-enrolments/${nw.id}/pay`, { token: oth.token, body: { totalAmount: 1, membershipAmount: 0.01 } }); expectStatus(r, 200, 'start payment');
        assert.equal(r.json.totalAmount, 240, 'amount comes from the server, not the browser'); assert.equal(r.json.membershipAmount, 200); assert.equal(r.json.activityAmount, 40);
        const payA = r.json.paymentId; const rowA: any = (await query('SELECT * FROM enrolment_payments WHERE id = ?', [payA]))[0];
        assert.equal(rowA.status, 'Pending'); assert.ok(String(rowA.stripePaymentIntentId).startsWith('pi_test_'));
        r = await call('POST', `/api/my-enrolments/${nw.id}/pay`, { token: oth.token }); expectStatus(r, 200, 'second attempt'); const payB = r.json.paymentId; const rowB: any = (await query('SELECT * FROM enrolment_payments WHERE id = ?', [payB]))[0];
        // a failed card leaves the fees unpaid
        let pl = evt('payment_intent.payment_failed', rowA.stripePaymentIntentId); r = await call('POST', '/api/payments/webhook', { raw: pl, headers: signed(pl) }); expectStatus(r, 200, 'failed payment webhook');
        assert.equal(((await query('SELECT status FROM enrolment_payments WHERE id = ?', [payA])) as any)[0].status, 'Failed');
        r = await call('GET', '/api/my-enrolments', { token: oth.token }); assert.equal(r.json.find((x: any) => x.id === nw.id).membershipFeePaid, false, 'still unpaid after a failed card');
        // a successful card marks both fees paid, notes it for the office and emails the parent once
        const mailsBefore = emails.filter(m => m.subject === 'Enrolment fees received').length;
        pl = evt('payment_intent.succeeded', rowB.stripePaymentIntentId);
        r = await call('POST', '/api/payments/webhook', { raw: pl, headers: signed(pl) }); expectStatus(r, 200, 'paid webhook');
        r = await call('POST', '/api/payments/webhook', { raw: pl, headers: signed(pl) }); expectStatus(r, 200, 'paid webhook replay');
        r = await call('GET', '/api/my-enrolments', { token: oth.token }); const paidDto = r.json.find((x: any) => x.id === nw.id);
        assert.equal(paidDto.membershipFeePaid, true); assert.equal(paidDto.activityFeePaid, true); assert.ok(paidDto.membershipFeePaidDate); assert.equal(paidDto.officeComment, undefined, 'parents never see office notes');
        r = await call('GET', `/api/enrolments/${nw.id}`, { token: C }); assert.match(r.json.officeComment, /Paid online by card: \$240\.00/); assert.equal((r.json.officeComment.match(/Paid online/g) ?? []).length, 1, 'replay adds no second note');
        assert.equal(emails.filter(m => m.subject === 'Enrolment fees received').length, mailsBefore + 1, 'one confirmation email');
        assert.equal(emails.filter(m => m.subject === 'Enrolment fees received').pop().to, 'other@x.org');
        r = await call('POST', `/api/my-enrolments/${nw.id}/pay`, { token: oth.token }); expectStatus(r, 400, 'nothing left to pay');
      }
      // a returning child of the same family is recognised from last year
      r = await call('DELETE', `/api/enrolments/${nw.id}`, { token: A }); expectStatus(r, 204, 'cleanup');
      r = await call('DELETE', `/api/enrolments/${prn.id}`, { token: A }); expectStatus(r, 204, 'cleanup 2');
    }
    ok('parent self-service: enrol, add a child, renew, pay the fees online (amount set by the server, failed and replayed webhooks safe), own forms only, office fields protected, cannot claim another family\'s student code');
  }

  // upgrade path: an older database without the new columns gets them added, with data kept
  for (const [t, c] of [['program_enrolments', 'emergencyContact2Name'], ['program_enrolments', 'emergencyContact2Mobile'], ['program_enrolments', 'emergencyContact2Relationship'], ['program_enrolments', 'enrolledBy'],
    ['program_enrolment_children', 'childAddress'], ['program_enrolment_children', 'childSuburb'], ['program_enrolment_children', 'childPostcode'], ['program_enrolment_children', 'medicalPlanNotes']])
    await exec(`ALTER TABLE ${t} DROP COLUMN ${c}`);
  const rowsBefore = await query('SELECT COUNT(*) AS n FROM program_enrolments');
  await ensureSchema(); await ensureSchema();
  r = await call('GET', `/api/enrolments/${enrolId}`, { token: C }); expectStatus(r, 200, 'enrolment after upgrade');
  assert.equal(r.json.enrolledBy, null); assert.equal(r.json.children[0].medicalPlanNotes, null);
  assert.equal((await query('SELECT COUNT(*) AS n FROM program_enrolments'))[0].n, rowsBefore[0].n, 'upgrade kept every row');
  ok('upgrade adds new enrolment columns, idempotent, keeps data');
  {
    const { backfillMembershipNumbers } = await import('../src/services/membership');
    await exec('UPDATE program_enrolments SET membershipNumber = NULL WHERE id = ?', [enrol2]);
    await backfillMembershipNumbers();
    const got: any[] = await query('SELECT id, membershipNumber FROM program_enrolments');
    assert.ok(got.every(x => /^M-\d+$/.test(x.membershipNumber)), 'older enrolments without a number are given one');
    assert.equal(new Set(got.map(x => x.membershipNumber)).size, got.length, 'all numbers unique after backfill');
  }
  ok('membership numbers: automatic, unique, reused for returning families, backfilled');

  // =========================== news and notices ===========================
  {
    let r2: any = await call('GET', '/api/news'); expectStatus(r2, 200, 'news is public'); assert.deepEqual(r2.json, []);
    r2 = await call('POST', '/api/news', { body: { title: 'x' } }); expectStatus(r2, 401, 'anonymous cannot post news');
    r2 = await call('POST', '/api/news', { token: A, body: { title: '' } }); expectStatus(r2, 400, 'title required');
    r2 = await call('POST', '/api/news', { token: A, body: { title: 'Bad', category: 'Gossip' } }); expectStatus(r2, 400, 'category checked');
    r2 = await call('POST', '/api/news', { token: A, body: { title: 'Bad', publishedOn: '12/31/2026' } }); expectStatus(r2, 400, 'date checked');
    r2 = await call('POST', '/api/news', { token: A, body: { title: 'Bad', imageUrl: 'javascript:alert(1)' } }); expectStatus(r2, 400, 'image must be a web address');
    r2 = await call('POST', '/api/news', { token: A, body: { title: 'Poya sermon', body: 'Details', category: 'News', publishedOn: '2026-12-01' } }); expectStatus(r2, 201, 'create news');
    const n1 = r2.json.id; assert.equal(r2.json.publishedOn, '2026-12-01');
    r2 = await call('POST', '/api/news', { token: A, body: { title: 'Keep the temple clean', category: 'notice' } }); expectStatus(r2, 201, 'create undated notice');
    const n2 = r2.json.id; assert.equal(r2.json.category, 'Notice'); assert.equal(r2.json.publishedOn, null);
    r2 = await call('POST', '/api/news', { token: A, body: { title: 'Draft', isPublished: false } }); expectStatus(r2, 201, 'create draft');
    const n3 = r2.json.id;
    r2 = await call('GET', '/api/news'); assert.equal(r2.json.length, 2, 'drafts are not public'); assert.equal(r2.json[0].id, n1, 'dated first, undated last');
    r2 = await call('GET', '/api/news?category=notice'); assert.equal(r2.json.length, 1);
    r2 = await call('GET', '/api/news/all', { token: A }); assert.equal(r2.json.length, 3, 'admin sees drafts');
    r2 = await call('PUT', `/api/news/${n3}`, { token: A, body: { title: 'Draft', isPublished: true } }); expectStatus(r2, 200, 'publish draft');
    r2 = await call('GET', '/api/news'); assert.equal(r2.json.length, 3);
    r2 = await call('DELETE', `/api/news/${n3}`, { token: patLinked.token }); expectStatus(r2, 403, 'member cannot delete news');
    r2 = await call('DELETE', `/api/news/${n3}`, { token: A }); expectStatus(r2, 204, 'delete news');
    r2 = await call('DELETE', `/api/news/${n3}`, { token: A }); expectStatus(r2, 404, 'already deleted');
    void n2;
  }
  ok('news and notices: public list, admin/secretary only editing, validation, drafts');

  // =========================== other ===========================
  r = await call('POST', '/api/auth/login', { raw: '{bad json' }); expectStatus(r, 400, 'malformed JSON');
  r = await call('POST', '/api/funds', { token: A, body: { name: 'x'.repeat(300), description: 'd', category: 'General' } }); expectStatus(r, 400, 'over-long value is a 400');
  assert.ok(!/ER_|sql/i.test(r.text), 'no SQL details leak to callers');
  ok('malformed JSON handled; DB errors never leak');

  server.close();

  // rate limiting uses a second app with limits on
  const limited = createApp({ rateLimits: true }).listen(0);
  const lb = `http://127.0.0.1:${(limited.address() as any).port}`;
  let tooMany = 0;
  for (let i = 0; i < 12; i++) { const x = await fetch(lb + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'a@b.c', password: 'x' }) }); if (x.status === 429) tooMany++; }
  assert.equal(tooMany, 2, 'login limited to 10 per 5 minutes');
  limited.close();
  ok('rate limiting on login (10 / 5 min)');

  await closePool();
  console.log(`\nALL ${passed} CHECK GROUPS PASSED`);
}

import { writeFile } from 'node:fs/promises';
async function Bun_writeFile(p: string, b: Buffer) { await writeFile(p, b); }

main().catch(e => { console.error('\nTEST FAILED:', e); process.exit(1); });
