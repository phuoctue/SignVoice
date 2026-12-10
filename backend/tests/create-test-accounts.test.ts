import {afterAll, beforeAll, beforeEach, expect, it, vi} from 'vitest';
import {execFileSync, spawnSync} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import mongoose, {Connection} from 'mongoose';
import * as argon2 from 'argon2';
import {SUBPROCESS_TEST_TIMEOUT_MS, SUBPROCESS_TIMEOUT_MS} from './load-tolerance';
// Cold tsx/PowerShell children are slow only when the machine is busy; the timeout is a hang guard.
vi.setConfig({testTimeout: SUBPROCESS_TEST_TIMEOUT_MS});

const directory = mkdtempSync(path.join(tmpdir(), 'cta1-'));
const envFile = path.join(directory, 'qa.env');
const accountsFile = path.join(directory, 'accounts.json');
const accounts = [
  {email: 'qa-user@example.invalid', displayName: 'QA User', role: 'USER'},
  {email: 'qa-staff@example.invalid', displayName: 'QA Staff', role: 'STAFF'},
  {email: 'qa-admin@example.invalid', displayName: 'QA Admin', role: 'ADMIN'},
];
let connection: Connection;
let sequence = 0;
const outputFile = () => path.join(directory, `credentials-${sequence++}.json`);
function cli(args: string[], source = `NODE_ENV=test\nMONGODB_URI=${process.env.MONGODB_URI}\n`) {
  writeFileSync(envFile, source);
  return spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', '--', 'scripts/create-test-accounts.ts', ...args],
    {encoding: 'utf8', timeout: SUBPROCESS_TIMEOUT_MS, env: {...process.env, NODE_ENV: 'test'}});
}
const base = () => ['--env-file', envFile, '--accounts-file', accountsFile];
const database = () => connection.name;
const apply = (file: string) => [...base(), '--apply', '--confirm', database(), '--output-file', file];

beforeAll(async () => {
  writeFileSync(accountsFile, JSON.stringify(accounts));
  connection = await mongoose.createConnection(process.env.MONGODB_URI!).asPromise();
});
beforeEach(async () => {await connection.dropDatabase();});
afterAll(async () => {
  await connection?.close();
  rmSync(directory, {recursive: true, force: true});
});

it('requires explicit env-file before doing any work', () => {
  const result = cli(['--accounts-file', accountsFile]);
  expect(result.status).toBe(1);
  expect(result.stdout + result.stderr).not.toMatch(/Password:|User123|Staff123|Admin123/);
});

it.each([
  'mongodb+srv://fixture:private-fixture@cluster0.mkxvifd.mongodb.net/signvoice',
  'mongodb+srv://fixture:private-fixture@cluster0.mkxvifd.mongodb.net/signvoice_test',
  'mongodb+srv://fixture:private-fixture@other.mongodb.net/signvoice_test',
  'mongodb://127.0.0.1/signvoice',
  'mongodb://127.0.0.1/other',
  'mongodb://127.0.0.1,example.invalid/signvoice_test',
  'mongodb://127.0.0.1/signvoice_test?proxyHost=example.invalid',
  'mongodb://127.0.0.1/signvoice_test?dbName=signvoice',
  'mongodb+srv://fixture:private-fixture@test-fixture.mongodb.net/signvoice_test?tls=false',
  'mongodb+srv://fixture:private-fixture@test-fixture.mongodb.net/signvoice_test?authSource=signvoice',
  'mongodb://127.0.0.1/signvoice_test#private-fixture',
  'invalid-private-fixture',
])('refuses an unsafe target offline and hides connection details (%#)', uri => {
  const file = outputFile();
  const result = cli([...base(), '--apply', '--confirm', 'signvoice_test', '--output-file', file],
    `MONGODB_URI="${uri}"\nTEST_ATLAS_CLUSTER_HOST=test-fixture.mongodb.net\n`);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('refused');
  expect(result.stdout + result.stderr).not.toMatch(/private-fixture|mongodb|:\/\//);
  expect(existsSync(file)).toBe(false);
});

it.each(['NODE_ENV=production', 'DEPLOY_TARGET=render-prod'])('rejects production deployment configuration (%s)', setting => {
  expect(cli(base(), `${setting}\nMONGODB_URI=${process.env.MONGODB_URI}\n`).status).toBe(1);
});

it('allows only the explicitly pinned TLS TEST Atlas target for an offline plan', () => {
  const source = 'MONGODB_URI=mongodb+srv://fixture:private-fixture@test-fixture.mongodb.net/signvoice_test\nTEST_ATLAS_CLUSTER_HOST=test-fixture.mongodb.net\nDEPLOY_TARGET=render-test\n';
  const result = cli(base(), source);
  expect(result.status).toBe(0);
  expect(result.stdout).toContain('dry-run');
  expect(result.stdout + result.stderr).not.toMatch(/private-fixture|mongodb|:\/\//);
});

it.each([
  ['--apply'], ['--apply', '--confirm', 'signvoice'], ['--apply', '--confirm', 'other'],
  ['--apply', '--dry-run'], ['--unknown'], ['--env-file'], ['--accounts-file'],
  ['--update-existing', '--update-existing'],
].map(extra => ({extra})))('rejects incomplete or ambiguous write arguments (%#)', ({extra}) => {
  expect(cli([...base(), ...extra]).status).toBe(1);
});

it('dry-run creates neither collections nor a credentials file', async () => {
  const file = outputFile();
  expect(cli([...base(), '--output-file', file]).status).toBe(0);
  expect(existsSync(file)).toBe(false);
  expect(await connection.db!.listCollections().toArray()).toEqual([]);
});

it('confirmed apply creates strong unique credentials privately, skips existing users, and is idempotent', async () => {
  const file = outputFile();
  const result = cli(apply(file));
  expect(result.status, result.stderr).toBe(0);
  const credentials = JSON.parse(readFileSync(file, 'utf8'));
  expect(credentials).toHaveLength(3);
  expect(new Set(credentials.map((row: {password: string}) => row.password)).size).toBe(3);
  if (process.platform !== 'win32') expect(statSync(file).mode & 0o777).toBe(0o600);
  else {
    const acl = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-Command',
      `$acl = Get-Acl -LiteralPath '${file.replace(/'/g, "''")}'; [pscustomobject]@{Protected=$acl.AreAccessRulesProtected; Sids=@($acl.Access | ForEach-Object {$_.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value})} | ConvertTo-Json -Compress`],
    {encoding: 'utf8', windowsHide: true}));
    const sid = execFileSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'whoami.exe'), ['/user', '/fo', 'csv', '/nh'], {encoding: 'utf8', windowsHide: true}).match(/S-1-\d+(?:-\d+)+/)![0];
    expect(acl).toEqual({Protected: true, Sids: [sid]});
  }
  for (const account of credentials) {
    expect(account.password.length).toBeGreaterThanOrEqual(24);
    expect(account.password).toMatch(/[A-Z]/);
    expect(account.password).toMatch(/[a-z]/);
    expect(account.password).toMatch(/[0-9]/);
    expect(account.password).toMatch(/[^a-z0-9]/i);
    expect(result.stdout + result.stderr).not.toContain(account.password);
    const user = await connection.collection('users').findOne({email: account.email});
    expect(user).toMatchObject({role: account.role, status: 'ACTIVE', accountType: 'LOCAL', isGuest: false});
    expect(await argon2.verify(user!.passwordHash, account.password)).toBe(true);
  }
  const users = connection.collection('users');
  await users.updateOne({email: accounts[0].email}, {$set: {role: 'ADMIN', status: 'SUSPENDED', suspensionReason: 'owner decision'}});
  await users.updateOne({email: accounts[1].email}, {$set: {status: 'DELETED'}});
  await users.updateOne({email: accounts[2].email}, {$set: {accountType: 'GOOGLE', googleProvider: {providerId: 'qa-subject'}}});
  const before = await users.find().sort({email: 1}).toArray();
  const rerunFile = outputFile();
  expect(cli(apply(rerunFile)).status).toBe(0);
  expect(JSON.parse(readFileSync(rerunFile, 'utf8'))).toEqual([]);
  expect(await users.find().sort({email: 1}).toArray()).toEqual(before);
});

it('explicit update changes only requested metadata and preserves existing password, status and sessions', async () => {
  expect(cli(apply(outputFile())).status).toBe(0);
  const users = connection.collection('users');
  await users.updateOne({email: accounts[0].email}, {$set: {role: 'ADMIN', status: 'SUSPENDED', suspensionReason: 'owner decision'}});
  const before = await users.findOne({email: accounts[0].email});
  const result = cli([...apply(outputFile()), '--update-existing']);
  expect(result.status, result.stderr).toBe(0);
  const after = await users.findOne({email: accounts[0].email});
  expect(after).toMatchObject({role: 'USER', status: 'SUSPENDED', suspensionReason: 'owner decision', passwordHash: before!.passwordHash});
  expect(after!.passwordVersion).toBe(before!.passwordVersion);
  const snapshot = await users.find().sort({email: 1}).toArray();
  expect(cli([...apply(outputFile()), '--update-existing']).status).toBe(0);
  expect(await users.find().sort({email: 1}).toArray()).toEqual(snapshot);
});

it('refuses to overwrite an owner output file before DB writes', async () => {
  const file = outputFile();
  writeFileSync(file, 'owner-data');
  const before = await connection.collection('users').find().toArray();
  expect(cli([...apply(file), '--update-existing']).status).toBe(1);
  expect(readFileSync(file, 'utf8')).toBe('owner-data');
  expect(await connection.collection('users').find().toArray()).toEqual(before);
});

it.each([
  [{...accounts[0], password: 'private-fixture-password'}],
  [{...accounts[0], role: 'ROOT'}],
  [{...accounts[0], email: 'invalid'}],
  [accounts[0], accounts[0]], [],
].map(rows => ({rows})))('refuses invalid manifests before connecting (%#)', ({rows}) => {
  const invalid = path.join(directory, 'invalid.json');
  writeFileSync(invalid, JSON.stringify(rows));
  const result = cli(['--env-file', envFile, '--accounts-file', invalid]);
  expect(result.status).toBe(1);
  expect(result.stdout + result.stderr).not.toContain('private-fixture-password');
});
