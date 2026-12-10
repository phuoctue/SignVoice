import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import dotenv from 'dotenv';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import {SUBPROCESS_TEST_TIMEOUT_MS, SUBPROCESS_TIMEOUT_MS} from './load-tolerance';
// Cold tsx/PowerShell children are slow only when the machine is busy; the timeout is a hang guard.
vi.setConfig({testTimeout: SUBPROCESS_TEST_TIMEOUT_MS});

const originalEnv = { ...process.env };
const backendRoot = path.resolve(__dirname, '..');
const scratch = mkdtempSync(path.join(tmpdir(), 'signvoice-env-unit-'));
const configFile = path.join(scratch, 'dummy-config');
const emptyConfig = path.join(scratch, 'empty-config');
const testAtlasUri = 'mongodb+srv://u:p@cluster-x.example.mongodb.net/signvoice_test';
writeFileSync(configFile, 'NODE_ENV=production\nMONGODB_URI=mongodb://localhost/file_database\n');
writeFileSync(emptyConfig, '');
const atlasFlagConfig = path.join(scratch, 'atlas-flag-config');
writeFileSync(atlasFlagConfig, 'SIGNVOICE_LOCAL_ATLAS=true\n');

async function load(overrides: Record<string, string | undefined> = {}) {
  vi.resetModules();
  process.env = { ...originalEnv, SIGNVOICE_ENV_FILE: configFile, NODE_ENV: 'test',
    MONGODB_URI: 'mongodb://127.0.0.1/signvoice_test_unit', ...overrides };
  if (!Object.hasOwn(overrides, 'SIGNVOICE_LOCAL_ATLAS')) delete process.env.SIGNVOICE_LOCAL_ATLAS;
  for (const [key, value] of Object.entries(overrides)) if (value === undefined) delete process.env[key];
  return import('../src/config/env');
}

afterEach(() => {
  process.env = { ...originalEnv };
  vi.restoreAllMocks();
  vi.resetModules();
});
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

describe('nonproduction MongoDB boundary (configuration only)', () => {
  it.each([
    ['localhost', 'mongodb://localhost/signvoice_test_unit'],
    ['127/8', 'mongodb://127.98.76.54:27018/signvoice_test_unit'],
    ['IPv6', 'mongodb://[::1]:27017/signvoice_test_unit'],
    ['expanded IPv6', 'mongodb://[0:0:0:0:0:0:0:1]/signvoice_test_unit'],
    ['credentials and query', 'mongodb://user:p%40ss@localhost:27017/signvoice_test_unit?authSource=admin'],
    ['multiple loopbacks', 'mongodb://localhost:27017,127.1.2.3:27018,[::1]:27019/signvoice_test_unit?replicaSet=local'],
  ])('accepts %s without connecting', async (_name, uri) => {
    const { env, validateEnv } = await load({ MONGODB_URI: uri });
    expect(env.MONGODB_URI).toBe(uri);
    expect(() => validateEnv()).not.toThrow();
  });

  it.each([
    ['Atlas', 'mongodb://user:private-pass@cluster.example.net/database'],
    ['SRV', 'mongodb+srv://user:private-pass@cluster.example.net/database'],
    ['loopback SRV', 'mongodb+srv://localhost/database'],
    ['mixed hosts', 'mongodb://localhost:27017,remote.example:27017/database'],
    ['mixed IPv6', 'mongodb://[::1]:27017,[2001:db8::1]:27017/database'],
    ['invalid scheme', 'https://localhost/database'],
    ['malformed', 'not a URI'],
    ['no host', 'mongodb:///database'],
    ['empty list host', 'mongodb://localhost,,127.0.0.1/database'],
    ['trailing empty host', 'mongodb://localhost,/database'],
    ['IPv4 lookalike', 'mongodb://127.0.0.1.evil.com/database'],
    ['localhost lookalike', 'mongodb://localhost.evil/database'],
    ['invalid port', 'mongodb://localhost:99999/database'],
    ['invalid credential escape', 'mongodb://user:%ZZ@localhost/database'],
    ['remote SOCKS proxy', 'mongodb://localhost/database?proxyHost=remote.example'],
    ['loopback SOCKS proxy', 'mongodb://localhost/database?proxyHost=127.0.0.1'],
  ])('rejects %s without leaking input', async (_name, uri) => {
    await expect(load({ MONGODB_URI: uri })).rejects.toThrow(/MONGODB_URI.*loopback/);
    try { await load({ MONGODB_URI: uri }); } catch (error) {
      expect(String(error)).not.toContain(uri);
      expect(String(error)).not.toContain('private-pass');
    }
  });

  it.each(['development', 'test', undefined])('blocks remote hosts with NODE_ENV=%s', async nodeEnv => {
    await expect(load({ NODE_ENV: nodeEnv, SIGNVOICE_ENV_FILE: emptyConfig, MONGODB_URI: 'mongodb://remote.example/database' }))
      .rejects.toThrow(/MONGODB_URI.*loopback/);
  });

  it('leaves production URI validation unchanged', async () => {
    const { env } = await load({ NODE_ENV: 'production', MONGODB_URI: 'mongodb+srv://cluster.example.net/database' });
    expect(env.isProduction).toBe(true);
  });

  it('allows the Local launcher to use Atlas in development on loopback HTTP', async () => {
    const { env } = await load({ NODE_ENV: 'development', SIGNVOICE_LOCAL_ATLAS: 'true',
      MONGODB_URI: 'mongodb+srv://cluster.example.mongodb.net/' });
    expect(env.isLocalAtlas).toBe(true);
    expect(env.LISTEN_HOST).toBe('127.0.0.1');
  });

  it('allows test Atlas with the process flag and exactly the signvoice_test database', async () => {
    const { env, validateEnv } = await load({ SIGNVOICE_LOCAL_ATLAS: 'true', MONGODB_URI: testAtlasUri });
    expect(env.isLocalAtlas).toBe(true);
    expect(env.LISTEN_HOST).toBe('127.0.0.1');
    expect(() => validateEnv()).not.toThrow();
  });

  it('ignores the Atlas flag when only the env file sets it for NODE_ENV=test (fails closed to loopback)', async () => {
    await expect(load({ SIGNVOICE_ENV_FILE: atlasFlagConfig, MONGODB_URI: testAtlasUri }))
      .rejects.toThrow(/MONGODB_URI.*loopback/);
  });

  it('still honours the Atlas flag from an env file in development (Local mode unchanged)', async () => {
    const { env } = await load({ NODE_ENV: 'development', SIGNVOICE_ENV_FILE: atlasFlagConfig,
      MONGODB_URI: 'mongodb+srv://cluster.example.mongodb.net/' });
    expect(env.isLocalAtlas).toBe(true);
  });

  it('rejects the Atlas flag in production even when only the env file sets it', async () => {
    await expect(load({ NODE_ENV: 'production', SIGNVOICE_ENV_FILE: atlasFlagConfig, MONGODB_URI: testAtlasUri }))
      .rejects.toThrow(/SIGNVOICE_LOCAL_ATLAS.*production/);
  });

  it.each(['', 'signvoice', 'test', 'admin', 'signvoice_test_', 'signvoice_test_isolated_1', 'SIGNVOICE_TEST'])('rejects test Atlas database %j', async database => {
    await expect(load({ SIGNVOICE_LOCAL_ATLAS: 'true',
      MONGODB_URI: new URL(`/${database}`, testAtlasUri).href }))
      .rejects.toThrow(/signvoice_test/);
  });

  it.each([undefined, 'false'])('still requires loopback when the test Atlas flag is %j', async flag => {
    await expect(load({ SIGNVOICE_LOCAL_ATLAS: flag, MONGODB_URI: testAtlasUri }))
      .rejects.toThrow(/MONGODB_URI.*loopback/);
  });

  it.each(['tls=false', 'proxyHost=127.0.0.1', 'proxyHost=proxy.example'])('rejects test Atlas with %s', async option => {
    await expect(load({ SIGNVOICE_LOCAL_ATLAS: 'true', MONGODB_URI: `${testAtlasUri}?${option}` }))
      .rejects.toThrow(/Atlas.*TLS.*SOCKS/);
  });

  it('rejects opting into Local Atlas in production', async () => {
    await expect(load({ NODE_ENV: 'production', SIGNVOICE_LOCAL_ATLAS: 'true', MONGODB_URI: testAtlasUri }))
      .rejects.toThrow(/SIGNVOICE_LOCAL_ATLAS.*production/);
  });
});

describe('Render cloud test target', () => {
  const render = { DEPLOY_TARGET: 'render-test', SIGNVOICE_LOCAL_ATLAS: 'true', MONGODB_URI: testAtlasUri,
    TEST_ATLAS_CLUSTER_HOST: 'Cluster-X.example.mongodb.net.' };

  it('listens publicly only with the launcher flag, the pinned test cluster and signvoice_test', async () => {
    const { env, validateEnv } = await load(render);
    expect(env.isRenderTest).toBe(true);
    expect(env.LISTEN_HOST).toBe('0.0.0.0');
    expect(() => validateEnv()).not.toThrow();
  });

  it.each([
    ['a missing cluster pin', { TEST_ATLAS_CLUSTER_HOST: undefined }],
    ['a blank cluster pin', { TEST_ATLAS_CLUSTER_HOST: ' ' }],
    ['another cluster', { MONGODB_URI: 'mongodb+srv://u:p@cluster-main.example.mongodb.net/signvoice_test' }],
    ['a pin that is only a suffix', { TEST_ATLAS_CLUSTER_HOST: 'example.mongodb.net' }],
  ])('fails closed with %s', async (_name, overrides) => {
    await expect(load({ ...render, ...overrides })).rejects.toThrow(/TEST_ATLAS_CLUSTER_HOST/);
  });

  it('still requires the signvoice_test database', async () => {
    await expect(load({ ...render, MONGODB_URI: new URL('/signvoice', testAtlasUri).href }))
      .rejects.toThrow(/signvoice_test/);
  });

  it.each([
    ['production', { NODE_ENV: 'production', SIGNVOICE_LOCAL_ATLAS: undefined }],
    ['development', { NODE_ENV: 'development' }],
    ['test without the launcher flag', { SIGNVOICE_LOCAL_ATLAS: undefined }],
    ['an unknown target', { DEPLOY_TARGET: 'render-prod' }],
    ['a blank target', { DEPLOY_TARGET: '' }],
  ])('rejects DEPLOY_TARGET in %s', async (_name, overrides) => {
    await expect(load({ ...render, ...overrides })).rejects.toThrow(/DEPLOY_TARGET/);
  });

  it('ignores DEPLOY_TARGET from an env file (stays on loopback)', async () => {
    const file = path.join(scratch, 'deploy-target-config');
    writeFileSync(file, 'DEPLOY_TARGET=render-test\n');
    const { env } = await load({ ...render, DEPLOY_TARGET: undefined, SIGNVOICE_ENV_FILE: file });
    expect(env.isRenderTest).toBe(false);
    expect(env.LISTEN_HOST).toBe('127.0.0.1');
  });

  it('enforces production-strength JWT secrets although NODE_ENV=test', async () => {
    const { validateEnv } = await load({ ...render, JWT_ACCESS_SECRET: 'short', JWT_REFRESH_SECRET: 'short-too' });
    expect(() => validateEnv()).toThrow(/at least 32/);
  });
});

describe('environment file resolution and precedence', () => {
  it('loads an absolute file from an unrelated cwd; process variables win', async () => {
    vi.spyOn(process, 'cwd').mockReturnValue(scratch);
    const { env } = await load();
    expect(env.NODE_ENV).toBe('test');
    expect(env.MONGODB_URI).toBe('mongodb://127.0.0.1/signvoice_test_unit');
  });

  it('resolves relative files against the backend root regardless of cwd', async () => {
    vi.spyOn(process, 'cwd').mockReturnValue(scratch);
    const { env } = await load({ SIGNVOICE_ENV_FILE: path.relative(backendRoot, configFile), MONGODB_URI: undefined });
    expect(env.MONGODB_URI).toBe('mongodb://localhost/file_database');
  });

  it('rejects a missing explicit file even with complete process configuration', async () => {
    await expect(load({ SIGNVOICE_ENV_FILE: path.join(scratch, 'missing-config') }))
      .rejects.toThrow(/SIGNVOICE_ENV_FILE/);
  });

  it.each(['', '   '])('rejects a blank explicit file selection %j without loading the default', async selection => {
    const loader = vi.spyOn(dotenv, 'config').mockReturnValue({});
    await expect(load({ SIGNVOICE_ENV_FILE: selection })).rejects.toThrow(/SIGNVOICE_ENV_FILE/);
    expect(loader).not.toHaveBeenCalled();
  });

  it('uses the backend default and tolerates its absence without reading a real env file', async () => {
    const loader = vi.spyOn(dotenv, 'config').mockReturnValue({ error: new Error('synthetic missing default') });
    vi.spyOn(process, 'cwd').mockReturnValue(scratch);
    const { env } = await load({ SIGNVOICE_ENV_FILE: undefined });
    expect(loader).toHaveBeenCalledWith({ path: path.join(backendRoot, '.env') });
    expect(env.NODE_ENV).toBe('test');
  });
});

describe('production launchers (no server execution)', () => {
  it.each([false, true])('Node launcher fails closed with missing file=%s', missing => {
    const code = readFileSync(path.join(backendRoot, 'start-3001.js'), 'utf8');
    const launchEnv: Record<string, string> = { NODE_ENV: 'development', SIGNVOICE_ENV_FILE: 'stale-file' };
    const expectedFile = path.join(scratch, '.env.production.local');
    const events: string[] = [];
    const run = () => vm.runInNewContext(code, {
      __dirname: scratch, process: { env: launchEnv },
      require: (id: string) => {
        if (id === 'node:path') return path;
        if (id === 'node:fs') return { existsSync: (file: string) =>
          file === path.join(scratch, '.env') || !missing && file === expectedFile };
        if (id === './dist/config/env.js') return { validateEnv: () => {
          expect(launchEnv.NODE_ENV).toBe('production');
          expect(launchEnv.SIGNVOICE_ENV_FILE).toBe(expectedFile);
          events.push('validate');
          throw new Error('synthetic invalid config');
        } };
        events.push('server import');
        throw new Error('server execution forbidden');
      },
    });
    expect(run).toThrow(missing ? /Missing.*production/ : /synthetic invalid config/);
    expect(events).toEqual(missing ? [] : ['validate']);
  });

  it.each([
    { name: 'Conveyor', entry: 'start-public-server.ps1', args: '-TrustProxy loopback -SkipBuild -SkipAi', noTunnel: false },
    { name: 'local -NoTunnel', entry: 'start-public-server.ps1', args: '-NoTunnel -SkipBuild -SkipAi', noTunnel: true },
    { name: 'local wrapper -Local', entry: 'start-signvoice.ps1', args: '-Local -SkipBuild', noTunnel: true },
    { name: 'local wrapper positional', entry: 'start-signvoice.ps1', args: 'Local -SkipBuild', noTunnel: true },
  ])('PowerShell $name refuses a missing selected file despite a decoy', ({ entry, args, noTunnel }) => {
    const repoScripts = path.join(backendRoot, '../scripts');
    const source = readFileSync(path.join(repoScripts, 'start-public-server.ps1'), 'utf8');
    const scripts = path.join(scratch, 'scripts');
    mkdirSync(scripts, { recursive: true });
    writeFileSync(path.join(scripts, 'start-public-server.ps1'), source);
    writeFileSync(path.join(scripts, 'start-signvoice.ps1'), readFileSync(path.join(repoScripts, 'start-signvoice.ps1')));
    const expectedFile = path.join(scratch, 'backend', noTunnel ? '.env' : '.env.production.local');
    mkdirSync(path.dirname(expectedFile), { recursive: true });
    const decoyFile = path.join(scratch, 'backend', noTunnel ? '.env.production.local' : '.env');
    const probe = path.join(scratch, `launcher-probe-${noTunnel}.ps1`);
    // Virtual existence fixtures prove no fallback without opening any .env file.
    const quote = (value: string) => `'${value.replace(/'/g, "''")}'`;
    writeFileSync(probe, [
      "$ErrorActionPreference = 'Stop'",
      '$global:signvoiceProbeLookups = @()',
      'function Test-Path {',
      '  param([string]$LiteralPath, [string]$PathType)',
      '  $global:signvoiceProbeLookups += $LiteralPath',
      `  return $LiteralPath -eq ${quote(decoyFile)}`,
      '}',
      `try { & ${quote(path.join(scripts, entry))} ${args} }`,
      'catch {',
      '  Write-Output $_.Exception.Message',
      "  Write-Output ('LOOKUPS=' + (ConvertTo-Json -InputObject @($global:signvoiceProbeLookups) -Compress))",
      '  exit 1',
      '}',
    ].join('\n'));
    const result = spawnSync('powershell.exe', ['-NoProfile', '-File', probe],
      { cwd: scratch, encoding: 'utf8', timeout: SUBPROCESS_TIMEOUT_MS });
    expect(result.status).toBe(1);
    expect(result.stdout + result.stderr).toMatch(noTunnel ? /Missing backend\/\.env\./ : /Missing.*production/);
    const lookups: string[] = JSON.parse(result.stdout.match(/^LOOKUPS=(.*)$/m)![1]);
    expect(lookups).toHaveLength(1);
    expect(path.basename(lookups[0])).toBe(path.basename(expectedFile));
    // Native realpath expands Windows 8.3 aliases on the existing parent, never the virtual file.
    expect(realpathSync.native(path.dirname(lookups[0])))
      .toBe(realpathSync.native(path.dirname(expectedFile)));
    expect(source).toMatch(/\$env:SIGNVOICE_ENV_FILE\s*=\s*\$envFile/);
    expect(source).toMatch(/\$env:NODE_ENV\s*=\s*if\s*\(\$NoTunnel\)\s*\{\s*'development'\s*\}\s*else\s*\{\s*'production'/);
    expect(source.indexOf("require('./dist/config/env.js').validateEnv()"))
      .toBeLessThan(source.indexOf('$serverProcess = Start-Process'));
  });
});
