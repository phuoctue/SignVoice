#!/usr/bin/env tsx
/** Create a development/test admin from explicit environment credentials. */
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {env} from '../src/config/env';
import {User} from '../src/models/User.model';
import * as argon2 from 'argon2';
import {createRequire} from 'node:module';

async function createAdmin() {
  const {validateAdminScriptEnvironment} = createRequire(__filename)('./admin-script-guard.cjs');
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
      role: 'ADMIN', status: 'ACTIVE', accountType: 'LOCAL', isGuest: false});
    console.log('Development/test admin created; credentials are not logged.');
  } finally {await disconnectDatabase();}
}

createAdmin().catch(() => {
  console.error('Admin creation refused or failed; verify target and explicit ADMIN_EMAIL/ADMIN_PASSWORD. Connection details hidden.');
  process.exitCode = 1;
});
