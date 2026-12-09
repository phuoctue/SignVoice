#!/usr/bin/env tsx
/** Create a development/test admin from explicit environment credentials. */
import {createRequire} from 'node:module';

async function createAdmin() {
  const scriptRequire = createRequire(__filename);
  const {assertAdminScriptTarget, validateAdminScriptEnvironment} = scriptRequire('./admin-script-guard.cjs');
  assertAdminScriptTarget(process.env);
  const {connectDatabase, disconnectDatabase} = scriptRequire('../src/config/database') as typeof import('../src/config/database');
  const {env} = scriptRequire('../src/config/env') as typeof import('../src/config/env');
  const {User, AccountType, AccountStatus, UserRole} = scriptRequire('../src/models/User.model') as typeof import('../src/models/User.model');
  const argon2 = scriptRequire('argon2') as typeof import('argon2');
  const {email, password} = validateAdminScriptEnvironment({...process.env, MONGODB_URI: env.MONGODB_URI}, process.argv.slice(2));
  await connectDatabase();
  try {
    const existing = await User.findOne({email});
    if (existing) {
      if (existing.role !== 'ADMIN' || existing.status !== 'ACTIVE') throw new Error('Existing account is not an active admin; no account was changed.');
      console.log('Active admin already exists; password unchanged.');
      return;
    }
    await User.create({email, passwordHash: await argon2.hash(password), displayName: 'System Administrator',
      role: UserRole.ADMIN, status: AccountStatus.ACTIVE, accountType: AccountType.LOCAL, isGuest: false});
    console.log('Development/test admin created; credentials are not logged.');
  } finally {await disconnectDatabase();}
}

createAdmin().catch(() => {
  console.error('Admin creation refused or failed; verify target and explicit ADMIN_EMAIL/ADMIN_PASSWORD. Connection details hidden.');
  process.exitCode = 1;
});
