#!/usr/bin/env tsx
// The historical db:seed target was missing; never substitute a destructive generic seed.
import {createRequire} from 'node:module';

try {
  const scriptRequire = createRequire(__filename);
  const {assertAdminScriptTarget, validateAdminScriptEnvironment} = scriptRequire('./admin-script-guard.cjs');
  assertAdminScriptTarget(process.env);
  const {env} = scriptRequire('../src/config/env') as typeof import('../src/config/env');
  validateAdminScriptEnvironment(
    {...process.env, MONGODB_URI: env.MONGODB_URI}, process.argv.slice(2));
  console.error('No generic seed is configured. Use db:seed:local-dictionary for its documented local-only fixture.');
} catch {
  console.error('Seed refused; production/non-test targets are protected.');
}
process.exitCode = 1;
