// Offline source checks only. Never loads dotenv, process.env or operational files.
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const require = createRequire(new URL('../backend/package.json', import.meta.url));
const {parse} = require('yaml');

export function evaluatePreflight(source) {
  const rows = [];
  const check = (id, ok, message) => rows.push({id, status: ok ? 'PASS' : 'FAIL', message});
  try {
    const document = parse(source.blueprint, {maxAliasCount: 0, logLevel: 'silent'});
    const services = document.services.filter(service => service.name === 'signvoice');
    if (services.length !== 1) throw new Error();
    const entries = services[0].envVars;
    const env = new Map(entries.map(entry => [entry.key, entry]));
    if (env.size !== entries.length) throw new Error();
    const value = key => String(env.get(key)?.value ?? '');
    const example = new Map([...source.example.matchAll(/^([A-Z_]+)=(.*)$/gm)].map(match => [match[1], match[2].trim()]));
    const flutter = /const cameraScorerVersion\s*=\s*['"]([^'"]+)['"]/.exec(source.flutter)?.[1];
    const web = /const CAMERA_SCORER_VERSION\s*=\s*['"]([^'"]+)['"]/.exec(source.web)?.[1];
    // An absent Blueprint pin uses the backend default; a Dashboard override is still unknown.
    const fallback = /scorerVersion:[^\n]+:\s*['"]([^'"]+)['"]/.exec(source.backend)?.[1];
    const scorer = value('CAMERA_SCORER_VERSION') || fallback;
    check('scorer', scorer === 'landmark-dtw-v2' && flutter === scorer && web === scorer &&
      example.get('CAMERA_SCORER_VERSION') === scorer,
      'CAMERA_SCORER_VERSION must match both v2 clients; owner must exclude a Dashboard v1 override.');
    check('mail', value('MAIL_PROVIDER') === 'brevo' && ['BREVO_API_KEY', 'MAIL_FROM_EMAIL'].every(key =>
      env.get(key)?.sync === false && example.has(key)),
    'MAIL_PROVIDER must be brevo with private BREVO_API_KEY and MAIL_FROM_EMAIL declarations; no values inspected.');
    check('noindex', ['', 'false'].includes(value('WEBSITE_INDEXABLE')) &&
      /WEBSITE_INDEXABLE:\s*['"]false['"]/.test(source.launcher),
      'Next launcher forces WEBSITE_INDEXABLE=false; verify rendered noindex and robots separately.');
    check('apk-hosts', value('PUBLIC_ORIGIN') === 'https://signvoice.id.vn' &&
      /String\.fromEnvironment\(\s*['"]API_BASE_URL['"]/.test(source.api) &&
      source.gradle.includes('gradleProperty("signVoiceAppLinkHost")') &&
      source.manifest.includes('android:host="${signVoiceAppLinkHost}"'),
    'Production origin and APK host override hooks; compiled APK hosts are NOT verified.');
    check('oauth-names', ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_CALLBACK_URL'].every(key => example.has(key)),
      'Google OAuth example declares required variable names only; credentials and console state are NOT verified.');
  } catch {
    check('blueprint', false, 'Unreadable or ambiguous production Blueprint; input details suppressed.');
  }
  try {
    check('indexes', JSON.parse(source.package).scripts['db:create-indexes:prod']?.includes('scripts/create-prod-indexes.ts') &&
      /if\s*\(apply && confirm !== 'signvoice'\)\s*throw/.test(source.indexes),
    'db:create-indexes:prod has an owner confirmation guard; no index script executed.');
  } catch { check('indexes', false, 'Production index command unavailable.'); }
  try {
    const job = parse(source.ci, {maxAliasCount: 0, logLevel: 'silent'})['db-backup'];
    check('backup', job.rules.some(rule => rule.if?.includes('$CI_PIPELINE_SOURCE == "schedule"') &&
      rule.if.includes('$CI_COMMIT_REF_PROTECTED == "true"')) &&
      job.script.some(command => command.includes('node scripts/backup-db.cjs')),
    'Protected scheduled backup job exists; active schedule, artifacts and restore drill are NOT verified.');
  } catch { check('backup', false, 'Protected scheduled backup job unavailable.'); }
  for (const [id, message] of [
    ['runtime', 'Owner: verify deployed env names/policy privately, especially no v1 scorer pin; authorize resume separately.'],
    ['apk', 'Owner: verify release API_BASE_URL=https://signvoice.id.vn/api/v1 and signVoiceAppLinkHost=signvoice.id.vn in build evidence and installed APK.'],
    ['providers', 'Owner: verify Brevo sender/delivery/reset and Google OAuth Production or documented Testing users.'],
    ['data', 'Owner: backup and restore drill, active daily schedule/independent watchdog, then review index dry-run before any confirmed apply.'],
    ['robots', 'Owner: verify HTML noindex, robots.txt Disallow: / and sitemap policy; retain noindex after resume.'],
  ]) rows.push({id, status: 'OWNER', message});
  return rows;
}

export function runPreflight() {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const files = {
    blueprint: 'render.prod.yaml', example: 'backend/.env.example',
    flutter: 'lib/features/learning/camera_practice/matcher.dart', web: 'apps/website/lib/camera-practice-api.ts',
    backend: 'backend/src/services/camera-practice.service.ts', launcher: 'backend/scripts/test-website.cjs',
    api: 'lib/services/api/api_config.dart', gradle: 'android/app/build.gradle.kts',
    manifest: 'android/app/src/main/AndroidManifest.xml', indexes: 'backend/scripts/create-prod-indexes.ts',
    package: 'backend/package.json', ci: '.gitlab-ci.yml',
  };
  let rows;
  try {
    rows = evaluatePreflight(Object.fromEntries(Object.entries(files).map(([key, file]) =>
      [key, readFileSync(path.join(root, file), 'utf8')])));
  } catch { rows = [{id: 'inputs', status: 'FAIL', message: 'Required source input unavailable; details suppressed.'}]; }
  for (const row of rows) console.log(`${row.status} ${row.id}: ${row.message}`);
  console.log('Offline source preflight only; OWNER items remain unverified. This is never authorization to resume.');
  return rows.some(row => row.status === 'FAIL') ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 2) {
    console.error('No arguments accepted; only fixed source files and example variable names are read.');
    process.exitCode = 2;
  } else process.exitCode = runPreflight();
}
