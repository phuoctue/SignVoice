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
import {contrastRatio, themeCreateBody} from '../src/validation/theme.validation';
import {initialThemes, initializeThemes} from '../src/services/theme-seed.service';
import {currentSeason, getAppearance, resolveAppearance, resolveThemeKey} from '../src/services/appearance.service';
import {realtimeBus} from '../src/services/realtime-bus.service';
import {env} from '../src/config/env';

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

describe('theme models and contrast', () => {
  it('computes WCAG contrast without rounding across the AA threshold', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBe(21);
    expect(contrastRatio('#777777', '#ffffff')).toBeLessThan(4.5);
    expect(contrastRatio('#767676', '#ffffff')).toBeGreaterThan(4.5);
  });
  it('validates every seeded palette, including muted text on all surfaces', async () => {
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
          expect(contrastRatio(palette.border, palette[background])).toBeGreaterThanOrEqual(3);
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
  it('rolls back catalog changes when the public DTO would reach 10 KB', async () => {
    const before = await InterfaceTheme.countDocuments();
    await expect(InterfaceTheme.findOne({key: 'default'})).resolves.toBeTruthy();
    let limited = false;
    for (let index = 0; index < 8; index++) {
      const result = await request(app).post('/api/v1/admin/themes').set(auth()).send({...custom, key: `capacity-${index}`});
      if (result.status === 409) {expect(result.body.error.code).toBe('APPEARANCE_TOO_LARGE'); limited = true; break;}
      expect(result.status).toBe(201);
    }
    expect(limited).toBe(true);
    expect(Buffer.byteLength(JSON.stringify({success: true, data: await getAppearance()}))).toBeLessThan(10240);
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
    expect(Buffer.byteLength(result.text)).toBeLessThan(10240);
    expect(result.body.data.themes).toHaveLength(10);
    for (const theme of result.body.data.themes) {
      expect(Object.keys(theme).sort()).toEqual(Object.keys(initialThemes[0]).sort());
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
