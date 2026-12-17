import {afterAll, beforeAll, describe, expect, it, vi} from 'vitest';
import request from 'supertest';
import {Application} from 'express';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {InterfaceTheme} from '../src/models/Theme.model';
import {SiteAppearance} from '../src/models/SiteAppearance.model';
import {User, UserRole} from '../src/models/User.model';
import {Role, permissions} from '../src/models/Role.model';
import {UserSettings} from '../src/models/UserSettings.model';
import {AuditAction, AuditLog} from '../src/models/AuditLog.model';
import {contrastRatio, MAX_THEMES, themeCreateBody} from '../src/validation/theme.validation';
import {initialThemes, initializeThemes, previousSeedPalettes} from '../src/services/theme-seed.service';
import {APPEARANCE_BUDGET_BYTES, currentSeason, getAppearance, resolveAppearance, resolveThemeKey} from '../src/services/appearance.service';
import {realtimeBus} from '../src/services/realtime-bus.service';
import {env} from '../src/config/env';
import {legacyThemePalettes} from './fixtures/legacy-theme-palettes';

let app: Application;
let admin: string, user: string, staff: string, reader: string, userId: string, roleId: string;
const password = 'ThemeTests123!';
const auth = (token = admin) => ({Authorization: `Bearer ${token}`});
const custom = {...initialThemes[1], key: 'custom-theme', name: 'Giao diện thử'};

beforeAll(async () => {
  await connectDatabase();
  await initializeThemes();
  app = await createApp();
  const tokens: string[] = [];
  for (const name of ['admin', 'user', 'staff', 'reader']) {
    const result = await request(app).post('/api/v1/auth/register').send({email: `themes-${name}@example.com`, password, displayName: `Theme ${name}`}).expect(201);
    const id = result.body.data.user.id;
    tokens.push(result.body.data.tokens.accessToken);
    if (name === 'admin') await User.findByIdAndUpdate(id, {role: UserRole.ADMIN});
    if (name === 'user') userId = id;
    if (name === 'staff') await User.findByIdAndUpdate(id, {role: UserRole.STAFF});
    if (name === 'reader') {
      const role = await Role.create({name: 'Theme reader', key: 'THEME_READER', permissions: ['staff:access', 'themes:read']});
      roleId = role.id;
      await User.findByIdAndUpdate(id, {customRoleId: role._id});
    }
  }
  [admin, user, staff, reader] = tokens;
});
afterAll(async () => {await disconnectDatabase();});

const seasonDates = [3, 6, 9, 12].map(month => new Date(Date.UTC(2026, month - 1, 1)));
const appearanceBytes = (data: unknown) => Buffer.byteLength(JSON.stringify({success: true, data}));

async function withCatalog(test: () => Promise<void>) {
  const themes = await InterfaceTheme.find().lean();
  const settings = await SiteAppearance.findById('site').lean();
  try {await test();} finally {
    await InterfaceTheme.deleteMany({});
    await InterfaceTheme.insertMany(themes);
    await SiteAppearance.replaceOne({_id: 'site'}, settings!);
  }
}

describe('theme models and contrast', () => {
  it('seeds all 17 themes with the eight new standard artwork/motif pairs under the public budget', async () => withCatalog(async () => {
    await InterfaceTheme.deleteMany({});
    await initializeThemes();
    expect(await InterfaceTheme.countDocuments()).toBe(17);
    expect(initialThemes.filter(theme => ['rung-tre', 'vinh-da', 'hoa-mai'].includes(theme.key))
      .map(theme => [theme.key, theme.palette.light.primary])).toEqual([
      ['rung-tre', '#146c34'], ['vinh-da', '#046c4e'], ['hoa-mai', '#8f5305'],
    ]);
    expect((await InterfaceTheme.find().sort({order: 1}).lean()).slice(9).map(({key, order, kind, artworkKey, motif}) =>
      [key, order, kind, artworkKey, motif])).toEqual(['trang-ram', 'ca-phe', 'rung-tre', 'bang-lang', 'dieu-giay', 'vinh-da', 'dem-sao', 'hoa-mai']
      .map((key, index) => [key, index + 9, 'STANDARD', key, key]));
    for (const date of seasonDates) expect(appearanceBytes(await getAppearance(date))).toBeLessThan(APPEARANCE_BUDGET_BYTES);
    const response = await request(app).get('/api/v1/appearance').expect(200);
    expect(Buffer.byteLength(response.text)).toBeLessThan(APPEARANCE_BUDGET_BYTES);
    console.info('17-theme GET /appearance bytes:', Buffer.byteLength(response.text));
  }));
  it('upgrades only untouched enabled legacy palettes, preserves metadata and is a no-op on repeat', async () => withCatalog(async () => {
    await InterfaceTheme.deleteMany({});
    expect(previousSeedPalettes).toEqual(legacyThemePalettes);
    await InterfaceTheme.insertMany(initialThemes.slice(0, 9).map(theme => ({...theme, palette: legacyThemePalettes[theme.key as keyof typeof legacyThemePalettes]})));
    await InterfaceTheme.updateOne({key: 'sen-hong'}, {$set: {name: 'Original name', order: 23}});
    await InterfaceTheme.updateOne({key: 'den-long'}, {$set: {'palette.light.accent': '#7f1d1d'}});
    await InterfaceTheme.updateOne({key: 'bien-xanh'}, {$set: {enabled: false}});
    await InterfaceTheme.updateOne({key: 'thu'}, {$set: {deletedAt: new Date()}});
    await InterfaceTheme.updateOne({key: 'xuan'}, {$set: {updatedBy: userId}});
    const before = await InterfaceTheme.find().sort({key: 1}).lean();
    await initializeThemes();
    const upgraded = await InterfaceTheme.findOne({key: 'sen-hong'}).lean();
    expect(upgraded).toEqual({...before.find(theme => theme.key === 'sen-hong'), palette: initialThemes[1].palette});
    for (const key of ['default', 'den-long', 'bien-xanh', 'thu', 'xuan']) {
      expect(await InterfaceTheme.findOne({key}).lean()).toEqual(before.find(theme => theme.key === key));
    }
    const once = await InterfaceTheme.find().sort({key: 1}).lean();
    await Promise.all([initializeThemes(), initializeThemes()]);
    expect(await InterfaceTheme.find().sort({key: 1}).lean()).toEqual(once);
  }));
  it('upgrades raw legacy palettes with reordered outer and nested keys', async () => withCatalog(async () => {
    await InterfaceTheme.deleteMany({});
    const reversed = (tokens: Record<string, string>) => Object.fromEntries(Object.entries(tokens).reverse());
    const timestamps = {createdAt: new Date('2025-01-01'), updatedAt: new Date('2025-02-01')};
    await InterfaceTheme.collection.insertOne({...initialThemes[6], ...timestamps,
      palette: {dark: reversed(legacyThemePalettes.ha.dark), light: reversed(legacyThemePalettes.ha.light)}});
    const before = await InterfaceTheme.collection.findOne({key: 'ha'});
    expect(Object.keys(before!.palette)).toEqual(['dark', 'light']);
    expect(Object.keys(before!.palette.dark)).toEqual(Object.keys(legacyThemePalettes.ha.dark).reverse());
    await initializeThemes();
    expect(await InterfaceTheme.collection.findOne({key: 'ha'})).toEqual({...before, palette: initialThemes[6].palette});
  }));
  it('lets an admin edit win between the legacy comparison and guarded write', async () => withCatalog(async () => {
    await InterfaceTheme.updateOne({key: 'ha'}, {$set: {palette: legacyThemePalettes.ha}});
    const updateOne = InterfaceTheme.collection.updateOne.bind(InterfaceTheme.collection);
    let edited = false;
    const write = vi.spyOn(InterfaceTheme.collection, 'updateOne').mockImplementation(async (filter, update, options) => {
      if (filter._id && !edited) {
        edited = true;
        await updateOne({_id: filter._id}, {$set: {'palette.light.accent': '#7f1d1d', updatedAt: new Date('2030-01-01')}});
      }
      return updateOne(filter, update, options);
    });
    try {await initializeThemes();} finally {write.mockRestore();}
    expect(edited).toBe(true);
    const stored = await InterfaceTheme.findOne({key: 'ha'}).lean();
    expect(stored!.palette).toEqual({...legacyThemePalettes.ha, light: {...legacyThemePalettes.ha.light, accent: '#7f1d1d'}});
    expect(stored!.updatedAt).toEqual(new Date('2030-01-01'));
  }));
  it('computes WCAG contrast without rounding across the AA threshold', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBe(21);
    expect(contrastRatio('#777777', '#ffffff')).toBeLessThan(4.5);
    expect(contrastRatio('#767676', '#ffffff')).toBeGreaterThan(4.5);
  });
  it('keeps seed text AA and decorative borders at WCAG 1.4.11 non-text contrast in light and dark', async () => {
    for (const theme of initialThemes) {
      expect(themeCreateBody.safeParse(theme).success).toBe(true);
      await expect(new InterfaceTheme(theme).validate()).resolves.toBeUndefined();
      for (const palette of Object.values(theme.palette)) {
        for (const foreground of ['text', 'mutedText'] as const) {
          for (const background of ['background', 'surface', 'surfaceAlt'] as const) expect(contrastRatio(palette[foreground], palette[background])).toBeGreaterThanOrEqual(4.5);
        }
        expect(contrastRatio(palette.primary, palette.primaryContrast)).toBeGreaterThanOrEqual(4.5);
        for (const background of ['background', 'surface', 'surfaceAlt'] as const) {
          expect(contrastRatio(palette.primary, palette[background])).toBeGreaterThanOrEqual(3);
          expect(contrastRatio(palette.border, palette[background]), `${theme.key} border/${background}`).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });
  it('rejects invalid model colors, contrast, bundled ids, slugs, seasons and protected defaults', async () => {
    for (const change of [
      {key: 'seasonal'}, {key: '../unsafe'}, {artworkKey: 'remote'}, {motif: 'url(https://example.com)'},
      {kind: 'SEASONAL', season: null}, {season: 'SPRING'}, {order: 0.5}, {name: ' '.repeat(4)},
      {palette: {...custom.palette, light: {...custom.palette.light, primary: '#fff'}}},
      {palette: {...custom.palette, dark: {...custom.palette.dark, text: custom.palette.dark.background}}},
      {palette: {...custom.palette, light: {...custom.palette.light, border: custom.palette.light.background}}},
      {key: 'default', enabled: false}, {key: 'default', deletedAt: new Date()},
      {key: 'default', kind: 'SEASONAL', season: 'SPRING'},
    ]) await expect(new InterfaceTheme({...custom, ...change}).validate()).rejects.toThrow();
    await expect(new SiteAppearance({_id: 'other'}).validate()).rejects.toThrow();
    await expect(new SiteAppearance({activeSeasonalThemeKey: 'https://example.com'}).validate()).rejects.toThrow();
  });
  it('has unique immutable keys and catalog/season indexes', () => {
    expect(InterfaceTheme.schema.path('key').options.immutable).toBe(true);
    expect(InterfaceTheme.schema.indexes()).toEqual(expect.arrayContaining([
      [expect.objectContaining({key: 1}), expect.objectContaining({unique: true})],
      [expect.objectContaining({deletedAt: 1, enabled: 1, order: 1}), expect.any(Object)],
    ]));
  });
});

describe('seasonal resolution', () => {
  const config = {seasonalEnabled: true, activeSeasonalThemeKey: null, defaultThemeKey: 'default'};
  it.each([['2026-03-01', 'xuan'], ['2026-06-01', 'ha'], ['2026-09-01', 'thu'], ['2026-12-01', 'dong']])('resolves automatic seasons for %s', (date, key) => {
    expect(resolveAppearance(initialThemes, config, new Date(date)).resolvedSeasonalThemeKey).toBe(key);
  });
  it('uses the Ho Chi Minh month boundary and an explicit pinned season', () => {
    expect(currentSeason(new Date('2026-02-28T16:59:59Z'))).toBe('WINTER');
    expect(currentSeason(new Date('2026-02-28T17:00:00Z'))).toBe('SPRING');
    const appearance = resolveAppearance(initialThemes, {...config, activeSeasonalThemeKey: 'thu'}, new Date('2026-03-01'));
    expect(resolveThemeKey('seasonal', appearance)).toBe('thu');
    expect(resolveThemeKey('missing', appearance)).toBe('thu');
    expect(resolveThemeKey('default', appearance)).toBe('default');
    expect(resolveThemeKey('sen-hong', appearance)).toBe('sen-hong');
  });
  it('falls through disabled/deleted selections, invalid configured references and seasonal-off to default', () => {
    const themes = initialThemes.filter(theme => theme.key !== 'sen-hong').map(theme => ({...theme, enabled: theme.key !== 'thu'}));
    const appearance = resolveAppearance(themes, {...config, activeSeasonalThemeKey: 'thu'});
    expect(resolveThemeKey('sen-hong', appearance)).toBe('default');
    expect(resolveThemeKey('thu', appearance)).toBe('default');
    expect(resolveAppearance(initialThemes, {...config, seasonalEnabled: false}).resolvedSeasonalThemeKey).toBe('default');
    expect(resolveAppearance(initialThemes, {...config, defaultThemeKey: 'missing', seasonalEnabled: false}).defaultThemeKey).toBe('default');
  });
});

describe('theme authorization and CRUD', () => {
  it('exposes grantable theme permissions through the existing roles API', async () => {
    expect(permissions).toEqual(expect.arrayContaining(['themes:read', 'themes:write']));
    const roles = await request(app).get('/api/v1/admin/roles').set(auth()).expect(200);
    expect(roles.body.data.find((role: {key: string}) => role.key === 'ADMIN').permissions).toEqual(expect.arrayContaining(['themes:read', 'themes:write']));
    await request(app).patch(`/api/v1/admin/roles/${roleId}`).set(auth()).send({name: 'Người xem giao diện', permissions: ['staff:access', 'themes:read']}).expect(200);
  });
  it('denies anonymous, ordinary user and ungranted staff on every admin operation', async () => {
    const attempts = [
      ['get', '/themes'], ['get', '/appearance'], ['post', '/themes'], ['post', '/themes/reorder'],
      ['patch', '/themes/sen-hong'], ['delete', '/themes/sen-hong'], ['patch', '/appearance'],
    ] as const;
    for (const [method, path] of attempts) {
      await request(app)[method](`/api/v1/admin${path}`).send({}).expect(401);
      for (const token of [user, staff]) await request(app)[method](`/api/v1/admin${path}`).set(auth(token)).send({}).expect(403);
    }
  });
  it('allows a reader to read and denies all writes before parsing request bodies', async () => {
    await request(app).get('/api/v1/admin/themes').set(auth(reader)).expect(200);
    await request(app).get('/api/v1/admin/appearance').set(auth(reader)).expect(200);
    for (const [method, path] of [['post', '/themes'], ['patch', '/themes/default'], ['delete', '/themes/default'], ['post', '/themes/reorder'], ['patch', '/appearance']] as const) {
      await request(app)[method](`/api/v1/admin${path}`).set(auth(reader)).send({}).expect(403);
    }
  });
  it('grants staff writes and revokes them dynamically on the existing token', async () => {
    await request(app).patch(`/api/v1/admin/roles/${roleId}`).set(auth()).send({permissions: ['staff:access', 'themes:read', 'themes:write']}).expect(200);
    await request(app).post('/api/v1/admin/themes').set(auth(reader)).send(custom).expect(201);
    await request(app).patch(`/api/v1/admin/roles/${roleId}`).set(auth()).send({permissions: ['staff:access', 'themes:read']}).expect(200);
    await request(app).patch('/api/v1/admin/themes/custom-theme').set(auth(reader)).send({name: 'Denied'}).expect(403);
    expect((await InterfaceTheme.findOne({key: 'custom-theme'}))!.name).toBe(custom.name);
  });
  it('rejects immutable keys, unbundled ids, malformed palettes and kind/season mismatches', async () => {
    for (const body of [{key: 'changed'}, {updatedBy: userId}, {deletedAt: new Date()}, {artworkKey: '../remote'}, {motif: 'flowers'},
      {palette: {...custom.palette, light: {...custom.palette.light, text: '#ffffff'}}}, {kind: 'SEASONAL'}, {season: 'SPRING'}]) {
      await request(app).patch('/api/v1/admin/themes/custom-theme').set(auth()).send(body).expect(400);
    }
    await request(app).post('/api/v1/admin/themes').set(auth()).send({...custom, key: 'bad-season', kind: 'SEASONAL'}).expect(400);
    await request(app).post('/api/v1/admin/themes').set(auth()).send(custom).expect(409);
  });
  it('protects the built-in default while allowing palette and name edits', async () => {
    await request(app).delete('/api/v1/admin/themes/default').set(auth()).expect(409);
    await request(app).patch('/api/v1/admin/themes/default').set(auth()).send({enabled: false}).expect(409);
    await request(app).patch('/api/v1/admin/themes/default').set(auth()).send({kind: 'SEASONAL', season: 'SPRING'}).expect(409);
    await request(app).patch('/api/v1/admin/themes/default').set(auth()).send({tagline: 'Lựa chọn quen thuộc'}).expect(200);
  });
  it('validates appearance references and protects the configured default from deletion/disablement', async () => {
    for (const body of [{activeSeasonalThemeKey: 'sen-hong'}, {activeSeasonalThemeKey: 'missing'}, {defaultThemeKey: 'xuan'}]) {
      await request(app).patch('/api/v1/admin/appearance').set(auth()).send(body).expect(400);
    }
    await request(app).patch('/api/v1/admin/appearance').set(auth()).send({defaultThemeKey: 'custom-theme', activeSeasonalThemeKey: 'thu'}).expect(200);
    await request(app).delete('/api/v1/admin/themes/custom-theme').set(auth()).expect(409);
    await request(app).patch('/api/v1/admin/themes/custom-theme').set(auth()).send({enabled: false}).expect(409);
    await request(app).patch('/api/v1/admin/appearance').set(auth()).send({defaultThemeKey: 'default', activeSeasonalThemeKey: null}).expect(200);
  });
  it('reorders the complete catalog atomically and rejects missing/duplicate/deleted keys', async () => {
    const listed = await request(app).get('/api/v1/admin/themes').set(auth()).expect(200);
    const keys = listed.body.data.map((theme: {key: string}) => theme.key).reverse();
    await request(app).post('/api/v1/admin/themes/reorder').set(auth()).send({keys: ['default', 'default']}).expect(400);
    await request(app).post('/api/v1/admin/themes/reorder').set(auth()).send({keys: ['default']}).expect(409);
    await request(app).post('/api/v1/admin/themes/reorder').set(auth()).send({keys}).expect(200);
    const result = await request(app).get('/api/v1/admin/themes').set(auth()).expect(200);
    expect(result.body.data.map((theme: {key: string}) => theme.key)).toEqual(keys);
  });
  it('rolls back catalog changes when the public DTO would reach 24 KB', async () => {
    const before = await InterfaceTheme.countDocuments();
    await expect(InterfaceTheme.findOne({key: 'default'})).resolves.toBeTruthy();
    let limited = false;
    for (let index = 0; index < MAX_THEMES; index++) {
      const result = await request(app).post('/api/v1/admin/themes').set(auth()).send({...custom, key: `capacity-${index}`, name: '界'.repeat(60), tagline: '界'.repeat(100)});
      if (result.status === 409) {expect(result.body.error.code).toBe('APPEARANCE_TOO_LARGE'); limited = true; break;}
      expect(result.status).toBe(201);
    }
    expect(limited).toBe(true);
    expect(Buffer.byteLength(JSON.stringify({success: true, data: await getAppearance()}))).toBeLessThan(APPEARANCE_BUDGET_BYTES);
    await InterfaceTheme.deleteMany({key: /^capacity-/});
    expect(await InterfaceTheme.countDocuments()).toBe(before);
  });
  it('commits audit entries and broadcasts invalidation only for successful writes', async () => {
    const event = vi.fn();
    const stop = realtimeBus.subscribe('appearance', event);
    await request(app).patch('/api/v1/admin/themes/custom-theme').set(auth()).send({tagline: 'Đã sửa'}).expect(200);
    expect(event).toHaveBeenCalledWith('appearance');
    const count = await AuditLog.countDocuments({action: AuditAction.THEME_UPDATE});
    event.mockClear();
    await request(app).patch('/api/v1/admin/themes/default').set(auth()).send({enabled: false}).expect(409);
    expect(event).not.toHaveBeenCalled();
    expect(await AuditLog.countDocuments({action: AuditAction.THEME_UPDATE})).toBe(count);
    stop();
    for (const action of [AuditAction.THEME_CREATE, AuditAction.THEME_UPDATE, AuditAction.THEME_REORDER, AuditAction.APPEARANCE_UPDATE]) {
      expect(await AuditLog.exists({action})).toBeTruthy();
    }
  });
  it('rolls back theme data when the audit insert fails', async () => {
    const before = await InterfaceTheme.findOne({key: 'custom-theme'}).lean();
    const insert = vi.spyOn(AuditLog, 'create').mockRejectedValueOnce(new Error('Isolated audit failure'));
    try {
      await request(app).patch('/api/v1/admin/themes/custom-theme').set(auth()).send({name: 'Should roll back'}).expect(500);
    } finally {insert.mockRestore();}
    expect(await InterfaceTheme.findOne({key: 'custom-theme'}).lean()).toEqual(before);
  });
});

describe('appearance cache, settings sync and safe seeding', () => {
  it('allows cross-origin clients to read ETag and send If-None-Match', async () => {
    const origin = env.CORS_ALLOWED_ORIGINS[0];
    const preflight = await request(app).options('/api/v1/appearance').set({Origin: origin,
      'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'If-None-Match'}).expect(204);
    expect(preflight.headers['access-control-allow-headers']).toContain('If-None-Match');
    const result = await request(app).get('/api/v1/appearance').set('Origin', origin).expect(200);
    expect(result.headers['access-control-expose-headers']).toContain('ETag');
  });
  it('serves a public small DTO, conditional ETags and changed representations', async () => {
    const result = await request(app).get('/api/v1/appearance').expect(200);
    expect(result.headers['cache-control']).toBe('public, max-age=60, stale-while-revalidate=60');
    expect(Buffer.byteLength(result.text)).toBeLessThan(APPEARANCE_BUDGET_BYTES);
    expect(result.body.data.themes).toHaveLength(initialThemes.length + 1);
    for (const theme of result.body.data.themes) {
      expect(Object.keys(theme).sort()).toEqual(Object.keys(initialThemes[0]).sort());
      const original = await InterfaceTheme.findOne({key: theme.key}).lean();
      for (const mode of ['light', 'dark'] as const) {
        expect(theme.palette[mode]).toEqual({p: original!.palette[mode].primary, pc: original!.palette[mode].primaryContrast,
          a: original!.palette[mode].accent, s: original!.palette[mode].surface, sa: original!.palette[mode].surfaceAlt,
          bg: original!.palette[mode].background, t: original!.palette[mode].text, mt: original!.palette[mode].mutedText, b: original!.palette[mode].border});
      }
    }
    const etag = result.headers.etag;
    await request(app).get('/api/v1/appearance').set('If-None-Match', etag).expect(304);
    await request(app).get('/api/v1/appearance').set('If-None-Match', `"other", W/${etag}`).expect(304);
    await request(app).patch('/api/v1/admin/themes/custom-theme').set(auth()).send({tagline: 'ETag mới'}).expect(200);
    const changed = await request(app).get('/api/v1/appearance').set('If-None-Match', etag).expect(200);
    expect(changed.headers.etag).not.toBe(etag);
    await request(app).get('/api/v1/admin/appearance').set(auth()).expect('Cache-Control', 'no-store');
  });
  it('syncs account preferences across clients and preserves the legacy mode field', async () => {
    const other = await request(app).post('/api/v1/auth/login').send({email: 'themes-user@example.com', password}).expect(200);
    const saved = await request(app).patch('/api/v1/users/settings').set(auth(user)).send({themeKey: 'sen-hong', themeMode: 'DARK', backgroundMotion: false, highContrast: true}).expect(200);
    expect(saved.body.data).toMatchObject({themeKey: 'sen-hong', theme: 'DARK', themeMode: 'DARK', backgroundMotion: false, highContrast: true, resolvedThemeKey: 'sen-hong'});
    const read = await request(app).get('/api/v1/users/settings').set(auth(other.body.data.tokens.accessToken)).expect(200);
    expect(read.body.data).toMatchObject({themeKey: 'sen-hong', themeMode: 'DARK', backgroundMotion: false});
    await request(app).patch('/api/v1/users/settings').set(auth(user)).send({theme: 'LIGHT'}).expect(200);
    const bootstrap = await request(app).get('/api/v1/users/bootstrap').set(auth(user)).expect(200);
    expect(bootstrap.body.data.settings).toMatchObject({themeKey: 'sen-hong', themeMode: 'LIGHT', theme: 'LIGHT', backgroundMotion: false});
    for (const body of [{theme: 'LIGHT', themeMode: 'DARK'}, {themeKey: '../unsafe'}, {themeMode: 'dark'}, {backgroundMotion: 'true'}, {resolvedThemeKey: 'default'}]) {
      await request(app).patch('/api/v1/users/settings').set(auth(user)).send(body).expect(400);
    }
  });
  it('resolves disabled and soft-deleted selections to seasonal then default without overwriting preferences', async () => {
    await request(app).patch('/api/v1/admin/appearance').set(auth()).send({activeSeasonalThemeKey: 'thu', seasonalEnabled: true}).expect(200);
    await request(app).patch('/api/v1/admin/themes/sen-hong').set(auth()).send({enabled: false}).expect(200);
    let read = await request(app).get('/api/v1/users/settings').set(auth(user)).expect(200);
    expect(read.body.data).toMatchObject({themeKey: 'sen-hong', resolvedThemeKey: 'thu'});
    await request(app).patch('/api/v1/users/settings').set(auth(user)).send({themeKey: 'custom-theme'}).expect(200);
    await request(app).delete('/api/v1/admin/themes/custom-theme').set(auth()).expect(200);
    read = await request(app).get('/api/v1/users/settings').set(auth(user)).expect(200);
    expect(read.body.data).toMatchObject({themeKey: 'custom-theme', resolvedThemeKey: 'thu'});
    await request(app).patch('/api/v1/admin/themes/thu').set(auth()).send({enabled: false}).expect(200);
    read = await request(app).get('/api/v1/users/settings').set(auth(user)).expect(200);
    expect(read.body.data.resolvedThemeKey).toBe('default');
    expect(await AuditLog.exists({action: AuditAction.THEME_DELETE})).toBeTruthy();
    await request(app).patch('/api/v1/admin/themes/custom-theme').set(auth()).send({name: 'No resurrection'}).expect(404);
    await request(app).delete('/api/v1/admin/themes/custom-theme').set(auth()).expect(404);
    await request(app).post('/api/v1/admin/themes').set(auth()).send(custom).expect(409);
    const appearance = await request(app).get('/api/v1/appearance').expect(200);
    expect(appearance.body.data.themes.map((theme: {key: string}) => theme.key)).not.toEqual(expect.arrayContaining(['sen-hong', 'custom-theme', 'thu']));
  });
  it('is idempotent across repeated/concurrent startup and retains edits, tombstones, settings and timestamps', async () => {
    const before = await InterfaceTheme.find().sort({key: 1}).lean();
    const appearance = await SiteAppearance.findById('site').lean();
    const settings = await UserSettings.findOne({userId}).lean();
    await Promise.all([initializeThemes(), initializeThemes()]);
    expect(await InterfaceTheme.find().sort({key: 1}).lean()).toEqual(before);
    expect(await SiteAppearance.findById('site').lean()).toEqual(appearance);
    expect(await UserSettings.findOne({userId}).lean()).toEqual(settings);
    await InterfaceTheme.deleteOne({key: 'dong'});
    await initializeThemes();
    expect(await InterfaceTheme.countDocuments({key: 'dong'})).toBe(1);
    expect((await InterfaceTheme.findOne({key: 'sen-hong'}))!.enabled).toBe(false);
  });
});

describe('catalog capacity and seasonal budget regressions', () => {
  it('upgrades nine legacy seeds plus six enabled custom themes without losing admin data or recovery access', async () => withCatalog(async () => {
    await InterfaceTheme.deleteMany({});
    await SiteAppearance.updateOne({_id: 'site'}, {$set: {seasonalEnabled: true, activeSeasonalThemeKey: null, defaultThemeKey: 'default'}});
    await InterfaceTheme.insertMany([
      ...initialThemes.slice(0, 9).map(theme => ({...theme, palette: legacyThemePalettes[theme.key as keyof typeof legacyThemePalettes]})),
      ...Array.from({length: 6}, (_, index) => ({...custom, key: `custom-${index}`, name: `Custom ${index}`,
        palette: legacyThemePalettes['sen-hong'], order: 17 + index, updatedBy: userId})),
    ]);
    const customBefore = await InterfaceTheme.find({key: /^custom-/}).sort({key: 1}).lean();
    await initializeThemes();
    expect(await InterfaceTheme.countDocuments()).toBe(23);
    expect(await InterfaceTheme.find({key: /^custom-/}).sort({key: 1}).lean()).toEqual(customBefore);
    const sizes = await Promise.all(seasonDates.map(async date => appearanceBytes(await getAppearance(date))));
    for (const size of sizes) expect(size).toBeLessThan(APPEARANCE_BUDGET_BYTES);
    console.info('23-theme legacy upgrade seasonal bytes:', sizes);
    const keys = (await InterfaceTheme.find().sort({key: -1}).lean()).map(theme => theme.key);
    await request(app).post('/api/v1/admin/themes/reorder').set(auth()).send({keys}).expect(200);
    await request(app).patch('/api/v1/admin/themes/custom-0').set(auth()).send({enabled: false}).expect(200);
  }));

  it('lets oversized catalogs disable, delete, reorder and shrink while rejecting growing creates and edits', async () => withCatalog(async () => {
    await InterfaceTheme.deleteMany({});
    await InterfaceTheme.insertMany([...initialThemes, ...Array.from({length: 29}, (_, index) => ({...custom,
      key: `oversized-${index}`, name: '界'.repeat(60), tagline: '界'.repeat(100), order: 17 + index}))]);
    const oversized = async () => {
      for (const date of seasonDates) expect(appearanceBytes(await getAppearance(date))).toBeGreaterThan(APPEARANCE_BUDGET_BYTES);
    };
    await oversized();
    const settings = await SiteAppearance.findById('site').lean();
    const auditCount = await AuditLog.countDocuments();
    const event = vi.fn();
    const stop = realtimeBus.subscribe('appearance', event);
    try {
      for (const response of [
        await request(app).post('/api/v1/admin/themes').set(auth()).send({...custom, key: 'oversized-new'}).expect(409),
        await request(app).patch('/api/v1/admin/themes/default').set(auth()).send({name: 'A'.repeat(60)}).expect(409),
      ]) expect(response.body.error.code).toBe('APPEARANCE_TOO_LARGE');
      expect(await InterfaceTheme.exists({key: 'oversized-new'})).toBeNull();
      expect(await SiteAppearance.findById('site').lean()).toEqual(settings);
      expect(await AuditLog.countDocuments()).toBe(auditCount);
      expect(event).not.toHaveBeenCalled();
    } finally {stop();}
    const keys = (await InterfaceTheme.find().sort({key: -1}).lean()).map(theme => theme.key);
    await request(app).post('/api/v1/admin/themes/reorder').set(auth()).send({keys}).expect(200);
    await request(app).patch('/api/v1/admin/themes/oversized-0').set(auth()).send({enabled: false}).expect(200);
    await oversized();
    await request(app).delete('/api/v1/admin/themes/oversized-1').set(auth()).expect(200);
    await oversized();
    await request(app).patch('/api/v1/admin/themes/oversized-2').set(auth()).send({tagline: ''}).expect(200);
    await oversized();
    expect((await InterfaceTheme.findOne({key: 'oversized-0'}))!.enabled).toBe(false);
    expect((await InterfaceTheme.findOne({key: 'oversized-1'}))!.deletedAt).toBeTruthy();
    expect((await InterfaceTheme.findOne({key: 'oversized-2'}))!.tagline).toBe('');
  }));

  it('reorders every non-deleted key after upgrading nine seeds plus 31 disabled custom rows', async () => withCatalog(async () => {
    await InterfaceTheme.deleteMany({});
    await InterfaceTheme.insertMany([
      ...initialThemes.slice(0, 9).map(theme => ({...theme, palette: legacyThemePalettes[theme.key as keyof typeof legacyThemePalettes]})),
      ...Array.from({length: 31}, (_, index) => ({...custom, key: `legacy-custom-${index}`, enabled: false})),
    ]);
    await initializeThemes();
    const keys = (await InterfaceTheme.find({deletedAt: null}).sort({key: -1}).lean()).map(theme => theme.key);
    expect(keys).toHaveLength(48);
    expect(keys.length).toBe(MAX_THEMES);
    await request(app).post('/api/v1/admin/themes/reorder').set(auth()).send({keys}).expect(200);
    expect((await InterfaceTheme.find({deletedAt: null}).sort({order: 1}).lean()).map(theme => theme.key)).toEqual(keys);
  }));
  it('serializes concurrent creation at capacity including disabled themes, reorders all keys and frees a deleted slot', async () => withCatalog(async () => {
    const before = await InterfaceTheme.countDocuments({deletedAt: null});
    await InterfaceTheme.insertMany(Array.from({length: MAX_THEMES - before - 1}, (_, index) => ({...custom, key: `limit-${index}`, enabled: false})));
    const auditBefore = await AuditLog.countDocuments({action: AuditAction.THEME_CREATE});
    const results = await Promise.all(['limit-last-a', 'limit-last-b'].map(key => request(app).post('/api/v1/admin/themes').set(auth()).send({...custom, key, enabled: false})));
    expect(results.map(result => result.status).sort()).toEqual([201, 409]);
    expect(results.find(result => result.status === 409)!.body.error).toMatchObject({code: 'THEME_LIMIT_REACHED', message: expect.stringContaining(String(MAX_THEMES))});
    expect(await AuditLog.countDocuments({action: AuditAction.THEME_CREATE})).toBe(auditBefore + 1);
    expect(await InterfaceTheme.countDocuments({deletedAt: null})).toBe(MAX_THEMES);
    const keys = (await InterfaceTheme.find({deletedAt: null}).sort({key: -1}).lean()).map(theme => theme.key);
    await request(app).post('/api/v1/admin/themes/reorder').set(auth()).send({keys}).expect(200);
    expect((await InterfaceTheme.find({deletedAt: null}).sort({order: 1}).lean()).map(theme => theme.key)).toEqual(keys);
    await request(app).post('/api/v1/admin/themes/reorder').set(auth()).send({keys: [...keys, 'limit-extra']}).expect(400);
    const blocked = await request(app).post('/api/v1/admin/themes').set(auth()).send({...custom, key: 'limit-extra', enabled: false}).expect(409);
    expect(blocked.body.error.code).toBe('THEME_LIMIT_REACHED');
    await request(app).delete(`/api/v1/admin/themes/${results.find(result => result.status === 201)!.body.data.key}`).set(auth()).expect(200);
    await request(app).post('/api/v1/admin/themes').set(auth()).send({...custom, key: 'limit-extra', enabled: false}).expect(201);
    expect(await InterfaceTheme.countDocuments({deletedAt: null})).toBe(MAX_THEMES);
  }));

  it('keeps every accepted seasonal DTO under 24 KB at catalog capacity with maximum UTF-8 fields', async () => withCatalog(async () => {
    const count = await InterfaceTheme.countDocuments({deletedAt: null});
    const enabledBefore = await InterfaceTheme.countDocuments({deletedAt: null, enabled: true});
    const fixtures = Array.from({length: MAX_THEMES - count}, (_, index) => ({...custom,
      key: `budget-${String(index).padStart(33, '0')}`, name: '界'.repeat(60), tagline: '界'.repeat(100),
      order: 100000, enabled: false, artworkKey: 'ruong-bac-thang', motif: 'ruong-bac-thang'}));
    await InterfaceTheme.insertMany(fixtures);
    let accepted = 0, rejected = false;
    for (const fixture of fixtures) {
      const result = await request(app).patch(`/api/v1/admin/themes/${fixture.key}`).set(auth()).send({enabled: true});
      if (result.status === 409) {expect(result.body.error.code).toBe('APPEARANCE_TOO_LARGE'); rejected = true; break;}
      expect(result.status).toBe(200);
      accepted++;
      for (const date of seasonDates) expect(appearanceBytes(await getAppearance(date))).toBeLessThan(APPEARANCE_BUDGET_BYTES);
    }
    expect(rejected).toBe(true);
    for (const date of seasonDates) expect(appearanceBytes(await getAppearance(date))).toBeLessThan(APPEARANCE_BUDGET_BYTES);
    expect(await InterfaceTheme.countDocuments({deletedAt: null})).toBe(MAX_THEMES);
    const result = await request(app).get('/api/v1/appearance').expect(200);
    expect(Buffer.byteLength(result.text)).toBeLessThan(APPEARANCE_BUDGET_BYTES);
    expect(result.body.data.themes.length).toBe(enabledBefore + accepted);
    expect(result.body.data.themes.every((theme: {enabled: boolean}) => theme.enabled)).toBe(true);
    expect(Object.keys(result.body.data).sort()).toEqual(['activeSeasonalThemeKey', 'defaultThemeKey', 'resolvedSeasonalThemeKey', 'season', 'seasonalEnabled', 'themes']);
  }));

  it('checks growth against every season and allows unchanged or shrinking oversized responses', async () => withCatalog(async () => {
    await InterfaceTheme.deleteMany({});
    await SiteAppearance.updateOne({_id: 'site'}, {$set: {seasonalEnabled: true, activeSeasonalThemeKey: null, defaultThemeKey: 'default'}});
    const springKey = `a${'s'.repeat(39)}`;
    await InterfaceTheme.insertMany([...initialThemes, {...custom, key: springKey, kind: 'SEASONAL', season: 'SPRING', order: 0},
      ...Array.from({length: MAX_THEMES - initialThemes.length - 1}, (_, index) => ({...custom, key: `rollover-${index}`, name: '界'.repeat(60), tagline: '', enabled: false}))]);
    const winter = seasonDates[3];
    for (let index = 0; index < MAX_THEMES - initialThemes.length - 1; index++) {
      const key = `rollover-${index}`;
      await InterfaceTheme.updateOne({key}, {$set: {enabled: true}});
      if (appearanceBytes(await getAppearance(winter)) > (APPEARANCE_BUDGET_BYTES - 1)) {
        await InterfaceTheme.updateOne({key}, {$set: {enabled: false}});
        break;
      }
    }
    for (const theme of await InterfaceTheme.find({enabled: true}).lean()) {
      const remaining = (APPEARANCE_BUDGET_BYTES - 1) - appearanceBytes(await getAppearance(winter));
      if (!remaining) break;
      await InterfaceTheme.updateOne({key: theme.key}, {$set: {tagline: theme.tagline + 'x'.repeat(Math.min(100 - theme.tagline.length, remaining))}});
    }
    expect(appearanceBytes(await getAppearance(winter))).toBe((APPEARANCE_BUDGET_BYTES - 1));
    expect(appearanceBytes(await getAppearance(seasonDates[0]))).toBe((APPEARANCE_BUDGET_BYTES + 35));
    const settings = await SiteAppearance.findById('site').lean();
    const auditCount = await AuditLog.countDocuments();
    const event = vi.fn();
    const stop = realtimeBus.subscribe('appearance', event);
    try {
      const result = await request(app).patch('/api/v1/admin/themes/default').set(auth()).send({name: 'A'.repeat(60)}).expect(409);
      expect(result.body.error.code).toBe('APPEARANCE_TOO_LARGE');
      expect(await SiteAppearance.findById('site').lean()).toEqual(settings);
      expect(await AuditLog.countDocuments()).toBe(auditCount);
      expect(event).not.toHaveBeenCalled();
    } finally {stop();}
    await request(app).patch('/api/v1/admin/themes/default').set(auth()).send({order: 0}).expect(200);
    const padded = await InterfaceTheme.findOne({enabled: true, tagline: /x{40}$/}).lean();
    await request(app).patch(`/api/v1/admin/themes/${padded!.key}`).set(auth()).send({tagline: padded!.tagline.slice(0, -35)}).expect(200);
    await request(app).patch(`/api/v1/admin/themes/${padded!.key}`).set(auth()).send({tagline: padded!.tagline.slice(0, -36)}).expect(200);
    expect(appearanceBytes(await getAppearance(seasonDates[0]))).toBe((APPEARANCE_BUDGET_BYTES - 1));
    for (const date of seasonDates) expect(appearanceBytes(await getAppearance(date))).toBeLessThan(APPEARANCE_BUDGET_BYTES);
  }));
});
