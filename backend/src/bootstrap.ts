import crypto from 'crypto';
import { config } from './config';
import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';
import { buildPoolOptions, ensureSchema, exec, insert, queryOne, scalar, update } from './db';
import { backfillMembershipNumbers, backfillStudentCodes } from './services/membership';
import { hashPassword, passwordErrors } from './auth';
import { ROLES } from './util';

// Runs at every start-up: creates missing tables, default org settings / program levels, and
// (if ADMIN_EMAIL + ADMIN_PASSWORD are set) the first Admin account.
// Loads seed/community-giving-test-data.sql through the database driver (more reliable than pasting
// into a web SQL editor). Only when SEED_TEST_DATA=true. It CLEARS the sample tables each time it runs.
async function loadTestData(): Promise<void> {
  const file = path.join(__dirname, '..', 'seed', 'community-giving-test-data.sql');
  const sql = fs.readFileSync(file, 'utf8').replace(/^USE\s+[^;]+;\s*$/im, '');
  const { typeCast: _ignored, ...opts } = buildPoolOptions() as any;
  const conn = await mysql.createConnection({ ...opts, multipleStatements: true });
  try {
    await conn.query(sql);
    console.log('TEST DATA LOADED (SEED_TEST_DATA=true). Remove SEED_TEST_DATA from the environment now, or it reloads on every start.');
  } catch (e: any) {
    console.error('Loading the test data failed:', e.message ?? e);
  } finally {
    await conn.end();
  }
}

export async function bootstrap(): Promise<void> {
  await ensureSchema();
  await backfillMembershipNumbers();
  await backfillStudentCodes();

  if (!(await scalar('SELECT id FROM organization_settings WHERE id = 1'))) {
    await insert('organization_settings', {
      id: 1, name: config.orgName || 'Our Community', shortName: config.orgShortName || null, type: 'CommunityCenter', tagline: '', contactEmail: '', contactPhone: '', address: '',
      logoUrl: null, currency: 'aud', programsLabel: 'Programs & Classes', programsEnabled: true, receiptFooterText: '',
    });
  } else if (config.orgName) {
    // Existing database still on the default name: apply the names from ORG_NAME / ORG_SHORT_NAME.
    const row: any = await queryOne('SELECT name, shortName FROM organization_settings WHERE id = 1');
    if (row?.name === 'Our Community') {
      await update('organization_settings', 1, { name: config.orgName, shortName: config.orgShortName || null });
      console.log(`Organization name set to "${config.orgName}"`);
    }
  }

  if (!(await scalar('SELECT id FROM program_levels LIMIT 1'))) {
    const names = ['Prep', ...Array.from({ length: 12 }, (_, i) => `Year ${i + 1}`)];
    for (let i = 0; i < names.length; i++) await insert('program_levels', { name: names[i], sortOrder: i, isActive: true });
  }

  if (config.adminEmail && config.adminPassword) {
    let user: any = await queryOne('SELECT * FROM users WHERE email = ?', [config.adminEmail]);
    if (!user) {
      const errors = passwordErrors(config.adminPassword);
      if (errors.length) { console.error('ADMIN_PASSWORD is too weak, admin account not created:', errors.join(' ')); return; }
      const id = crypto.randomUUID();
      await insert('users', {
        id, email: config.adminEmail, passwordHash: await hashPassword(config.adminPassword), fullName: config.adminName,
        isActive: true, createdAtUtc: new Date(),
      });
      await insert('user_roles', { userId: id, role: 'Member' });
      user = { id };
      console.log(`Created admin account ${config.adminEmail}`);
    }
    if (!(await queryOne('SELECT 1 AS x FROM user_roles WHERE userId = ? AND role = ?', [user.id, 'Admin']))) {
      await insert('user_roles', { userId: user.id, role: 'Admin' });
      console.log(`Granted Admin role to ${config.adminEmail}`);
    }
  }
  void ROLES; void update;

  if (config.seedTestData) {
    // The sample data is loaded once. Without this guard it wiped every enrolment on each restart.
    await exec("CREATE TABLE IF NOT EXISTS app_flags (name VARCHAR(60) NOT NULL PRIMARY KEY, value VARCHAR(255) NULL, setAtUtc DATETIME NULL)");
    const loaded = await scalar("SELECT name FROM app_flags WHERE name = 'test_data_loaded'");
    if (config.seedReload || !loaded) {
      await loadTestData();
      await exec("DELETE FROM app_flags WHERE name = 'test_data_loaded'");
      await exec("INSERT INTO app_flags (name, value, setAtUtc) VALUES ('test_data_loaded', 'yes', UTC_TIMESTAMP())");
    } else {
      console.log('Test data was loaded earlier and is NOT reloaded, so your test entries are kept. Set SEED_TEST_DATA=reload for one start to wipe and reload it, then change it back to true or remove it.');
    }
  }
}
