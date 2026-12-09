#!/usr/bin/env tsx
import {UserRole, AccountType, AccountStatus} from '../src/models/User.model';
import {randomBytes} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {open} from 'node:fs/promises';
import {isIP} from 'node:net';
import path from 'node:path';
import {parse} from 'dotenv';
import mongoose from 'mongoose';

type Account = {email: string; displayName: string; role: 'USER' | 'STAFF' | 'ADMIN'};
type Arguments = {apply: boolean; dryRun?: boolean; updateExisting?: boolean;
  envFile?: string; accountsFile?: string; outputFile?: string; confirm?: string};

function parseArguments(args: string[]) {
  const options: Arguments = {apply: false};
  const values = {'--env-file': 'envFile', '--accounts-file': 'accountsFile',
    '--output-file': 'outputFile', '--confirm': 'confirm'} as const;
  const flags = {'--apply': 'apply', '--dry-run': 'dryRun', '--update-existing': 'updateExisting'} as const;
  for (let i = 0; i < args.length; i++) {
    const flag = Object.hasOwn(flags, args[i]) ? flags[args[i] as keyof typeof flags] : undefined;
    if (flag && !options[flag]) options[flag] = true;
    else {
      const key = Object.hasOwn(values, args[i]) ? values[args[i] as keyof typeof values] : undefined;
      const value = args[++i];
      if (!key || options[key] !== undefined || !value?.trim() || value.startsWith('--')) throw new Error('Invalid arguments.');
      options[key] = value;
    }
  }
  if (!options.envFile || !options.accountsFile || options.apply && (options.dryRun || !options.confirm || !options.outputFile)) {
    throw new Error('Explicit env and accounts files required; apply requires confirmation and private output file.');
  }
  return options;
}

/** Offline allowlist: no app config imports, DNS, driver connection or implicit DDL. */
export function validateTestAccountEnvironment(source: NodeJS.ProcessEnv) {
  try {
    if (source.NODE_ENV === 'production' || source.DEPLOY_TARGET && source.DEPLOY_TARGET !== 'render-test') throw new Error();
    const uri = source.MONGODB_URI!, url = new URL(uri);
    const allowed = new Set(['retrywrites', 'w', 'appname', 'authsource', 'maxpoolsize', 'readpreference',
      'wtimeoutms', 'serverselectiontimeoutms', 'replicaset']);
    const seen = new Set<string>();
    for (const [key, value] of url.searchParams) {
      const name = key.toLowerCase();
      if (!allowed.has(name) || seen.has(name) || name === 'authsource' && value !== 'admin') throw new Error();
      seen.add(name);
    }
    const target = new mongoose.mongo.MongoClient(uri).options;
    const host = target.srvHost?.toLowerCase();
    const productionHost = 'cluster0.mkxvifd.mongodb.net';
    const loopback = url.protocol === 'mongodb:' && !host && target.hosts.length > 0 &&
      target.hosts.every(({host}) => host === 'localhost' || host === '::1' || typeof host === 'string' && isIP(host) === 4 && host.startsWith('127.'));
    const atlas = url.protocol === 'mongodb+srv:' && host === source.TEST_ATLAS_CLUSTER_HOST?.toLowerCase() &&
      host?.endsWith('.mongodb.net') && host !== productionHost && host !== source.PROD_ATLAS_CLUSTER_HOST?.toLowerCase() &&
      target.tls === true && target.dbName === 'signvoice_test';
    if (url.hash || target.proxyHost || target.dbName === 'signvoice' || host === productionHost ||
        url.pathname !== `/${target.dbName}` || !/^signvoice_test(?:_[a-z0-9_]+)?$/i.test(target.dbName ?? '') ||
        !(loopback || atlas)) throw new Error();
    return target.dbName!;
  } catch {throw new Error('Test account target refused.');}
}

function readAccounts(file: string): Account[] {
  try {
    const rows: unknown = JSON.parse(readFileSync(path.resolve(file), 'utf8'));
    if (!Array.isArray(rows) || rows.length === 0) throw new Error();
    const emails = new Set<string>();
    return rows.map(row => {
      if (!row || typeof row !== 'object' || Object.keys(row).sort().join(',') !== 'displayName,email,role' ||
          typeof row.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email.trim()) ||
          typeof row.displayName !== 'string' || row.displayName.trim().length < 2 || row.displayName.trim().length > 50 ||
          !['USER', 'STAFF', 'ADMIN'].includes(row.role)) throw new Error();
      const email = row.email.trim().toLowerCase();
      if (emails.has(email)) throw new Error();
      emails.add(email);
      return {email, displayName: row.displayName.trim(), role: row.role};
    });
  } catch {throw new Error('Accounts file refused.');}
}

async function privateOutput(file: string) {
  const absolute = path.resolve(file);
  // Exclusive creation refuses existing files/symlinks; no secret is written until ACLs are restricted.
  const handle = await open(absolute, 'wx', 0o600);
  try {
    if (process.platform === 'win32') {
      const system32 = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');
      const identity = execFileSync(path.join(system32, 'whoami.exe'), ['/user', '/fo', 'csv', '/nh'], {encoding: 'utf8', windowsHide: true});
      const sid = identity.match(/S-1-\d+(?:-\d+)+/)?.[0];
      if (!sid) throw new Error();
      execFileSync(path.join(system32, 'icacls.exe'), [absolute, '/inheritance:r', '/grant:r', `*${sid}:F`], {stdio: 'pipe', windowsHide: true});
    } else await handle.chmod(0o600);
    return handle;
  } catch (error) {await handle.close(); throw error;}
}

export async function runCreateTestAccounts(args: string[], log = console.log) {
  const options = parseArguments(args);
  let source: NodeJS.ProcessEnv;
  try {source = parse(readFileSync(path.resolve(options.envFile!), 'utf8'));}
  catch {throw new Error('Explicit env file unreadable.');}
  const database = validateTestAccountEnvironment(source);
  if (options.confirm !== undefined && options.confirm !== database) throw new Error('Database confirmation refused.');
  const accounts = readAccounts(options.accountsFile!);
  log(`Test accounts: ${options.apply ? 'apply' : 'dry-run'}; ${accounts.length} requested.`);
  if (!options.apply) {
    log('Offline plan only; existing accounts are skipped unless --update-existing is given.');
    return;
  }
  const output = await privateOutput(options.outputFile!);
  const connection = mongoose.createConnection();
  try {
    // Load only the user schema, after all target/input checks; keep the app's connection untouched.
    const {User} = await import('../src/models/User.model');
    const argon2 = await import('argon2');
    const schema = User.schema.clone();
    schema.set('autoCreate', false);
    schema.set('autoIndex', false);
    const users = connection.model('User', schema);
    await connection.openUri(source.MONGODB_URI!, {autoCreate: false, autoIndex: false,
      serverSelectionTimeoutMS: 5000, readPreference: 'primary', writeConcern: {w: 'majority'}});
    const planned = [];
    for (const account of accounts) {
      const existing = await users.findOne({email: account.email});
      // Existing credentials, account state, reset tokens and sessions are never reset by this tool.
      const password = existing ? undefined : `Aa1!${randomBytes(24).toString('base64url')}`;
      planned.push({account, existing, password});
    }
    const credentials = planned.filter(row => row.password).map(({account, password}) => ({...account, password}));
    await output.writeFile(JSON.stringify(credentials, null, 2) + '\n');
    await output.sync();
    // Provision only the existing schema's unique email index, preventing concurrent duplicate inserts.
    await users.collection.createIndex({email: 1}, {name: 'oauth_email_unique', unique: true, sparse: true});
    for (const {account, existing, password} of planned) {
      if (existing) {
        if (options.updateExisting && (existing.role !== account.role || existing.displayName !== account.displayName)) {
          await users.updateOne({_id: existing._id}, {$set: {displayName: account.displayName, role: account.role}});
          log(`${account.role}: updated metadata.`);
        } else log(`${account.role}: exists; skipped.`);
      } else {
        await users.create({...account, role: account.role as UserRole, passwordHash: await argon2.hash(password!),
          status: AccountStatus.ACTIVE, accountType: AccountType.LOCAL, isGuest: false});
        log(`${account.role}: created.`);
      }
    }
    log('Complete; new credentials are in the private output file only.');
  } finally {
    try {await output.close();} finally {await connection.close();}
  }
}

if (require.main === module) {
  runCreateTestAccounts(process.argv.slice(2)).catch(() => {
    console.error('Test account creation refused or failed. Verify --env-file, --accounts-file, target and --apply --confirm <db> --output-file <new private file>. Details hidden; inspect partial results before retrying.');
    process.exitCode = 1;
  });
}
