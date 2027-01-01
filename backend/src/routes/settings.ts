import { Router } from 'express';
import { insert, queryOne, update } from '../db';
import { authorize } from '../auth';
import { h, ENUMS, matchEnum } from '../util';

export const settingsRouter = Router();

export const DEFAULT_SETTINGS = {
  id: 1, name: 'Our Community', shortName: '', type: 'CommunityCenter', tagline: '', contactEmail: '', contactPhone: '', address: '',
  logoUrl: null as string | null, currency: 'aud', programsLabel: 'Programs & Classes', programsEnabled: true, receiptFooterText: '',
};

const toDto = (s: any) => ({
  name: s.name, shortName: s.shortName || s.name, type: s.type, tagline: s.tagline, contactEmail: s.contactEmail, contactPhone: s.contactPhone,
  address: s.address, logoUrl: s.logoUrl ?? null, currency: s.currency, programsLabel: s.programsLabel, programsEnabled: s.programsEnabled,
});

export const getOrgSettings = async () => (await queryOne('SELECT * FROM organization_settings WHERE id = 1')) ?? DEFAULT_SETTINGS;

// PUBLIC — the frontend needs this before login to show the organization's name and wording.
settingsRouter.get('/', h(async (_req, res) => { res.json(toDto(await getOrgSettings())); }));

settingsRouter.put('/', authorize('Admin'), h(async (req, res) => {
  const b = req.body ?? {};
  const type = matchEnum(b.type, ENUMS.OrganizationType);
  if (!type) { res.status(400).send('Invalid organization type. Use Temple, Church, Mosque, Synagogue, Ngo, CommunityCenter, or Other.'); return; }
  const data = {
    name: b.name ?? '', shortName: String(b.shortName ?? '').trim() || null, type, tagline: b.tagline ?? '', contactEmail: b.contactEmail ?? '', contactPhone: b.contactPhone ?? '',
    address: b.address ?? '', logoUrl: b.logoUrl ?? null,
    currency: String(b.currency ?? '').trim() ? String(b.currency).toLowerCase() : 'aud',
    programsLabel: b.programsLabel ?? '', programsEnabled: !!b.programsEnabled, receiptFooterText: b.receiptFooterText ?? '',
  };
  if (await queryOne('SELECT id FROM organization_settings WHERE id = 1')) await update('organization_settings', 1, data);
  else await insert('organization_settings', { id: 1, ...data });
  res.json(toDto(await getOrgSettings()));
}));
