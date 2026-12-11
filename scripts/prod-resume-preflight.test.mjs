import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evaluatePreflight} from './prod-resume-preflight.mjs';

const good = () => ({
  blueprint: `services:
  - name: signvoice
    envVars:
      - key: CAMERA_SCORER_VERSION
        value: landmark-dtw-v2
      - key: MAIL_PROVIDER
        value: brevo
      - key: BREVO_API_KEY
        sync: false
      - key: MAIL_FROM_EMAIL
        sync: false
      - key: WEBSITE_INDEXABLE
        value: "false"
      - key: PUBLIC_ORIGIN
        value: https://signvoice.id.vn
`,
  example: 'CAMERA_SCORER_VERSION=landmark-dtw-v2\nMAIL_PROVIDER=smtp\nBREVO_API_KEY=\nMAIL_FROM_EMAIL=\nGOOGLE_CLIENT_ID=\nGOOGLE_CLIENT_SECRET=\nGOOGLE_CALLBACK_URL=\n',
  flutter: "const cameraScorerVersion = 'landmark-dtw-v2';",
  web: 'export const CAMERA_SCORER_VERSION = "landmark-dtw-v2";',
  backend: "scorerVersion: version.safeParse(process.env.CAMERA_SCORER_VERSION).success ? process.env.CAMERA_SCORER_VERSION! : 'landmark-dtw-v2',",
  launcher: "WEBSITE_INDEXABLE: 'false'",
  api: "String.fromEnvironment('API_BASE_URL', defaultValue: 'http://localhost:3000/api/v1')",
  gradle: 'providers.gradleProperty("signVoiceAppLinkHost")',
  manifest: '<data android:host="${signVoiceAppLinkHost}" android:path="/auth/reset-password"/>',
  indexes: "if (apply && confirm !== 'signvoice') throw new Error('Writes require --apply --confirm signvoice.');",
  package: JSON.stringify({scripts: {'db:create-indexes:prod': 'node --require tsx/cjs -- scripts/create-prod-indexes.ts'}}),
  ci: 'db-backup:\n  rules:\n    - if: \'$CI_PIPELINE_SOURCE == "schedule" && $CI_COMMIT_REF_PROTECTED == "true"\'\n  script:\n    - node scripts/backup-db.cjs\n',
});
const failures = source => evaluatePreflight(source).filter(row => row.status === 'FAIL').map(row => row.id);

test('good fixture passes static checks but still requires owner evidence', () => {
  assert.deepEqual(failures(good()), []);
  assert.equal(evaluatePreflight(good()).filter(row => row.status === 'OWNER').length, 5);
});

for (const [name, change, id] of [
  ['stale scorer pin', s => {s.blueprint = s.blueprint.replace('landmark-dtw-v2', 'landmark-dtw-v1');}, 'scorer'],
  ['client version mismatch', s => {s.web = s.web.replace('v2', 'v1');}, 'scorer'],
  ['mail disabled', s => {s.blueprint = s.blueprint.replace('value: brevo', 'value: none');}, 'mail'],
  ['secret declaration missing', s => {s.blueprint = s.blueprint.replace('BREVO_API_KEY', 'OTHER');}, 'mail'],
  ['indexable production', s => {s.blueprint = s.blueprint.replace('value: "false"', 'value: "true"');}, 'noindex'],
  ['missing noindex enforcement', s => {s.launcher = '';}, 'noindex'],
  ['stale unpinned backend scorer default', s => {
    s.backend = s.backend.replace('v2', 'v1');
    s.blueprint = s.blueprint.replace('      - key: CAMERA_SCORER_VERSION\n        value: landmark-dtw-v2\n', '');
  }, 'scorer'],
  ['wrong canonical host', s => {s.blueprint = s.blueprint.replace('https://signvoice.id.vn', 'https://test.signvoice.id.vn');}, 'apk-hosts'],
  ['index confirmation removed', s => {s.indexes = '';}, 'indexes'],
  ['backup schedule rule removed', s => {s.ci = 'db-backup: {}';}, 'backup'],
]) test(`bad fixture rejects ${name}`, () => {
  const source = good(); change(source); assert.ok(failures(source).includes(id));
});

test('malformed or duplicate YAML fails closed without reflecting input', () => {
  const source = good(); source.blueprint = 'services: [SENSITIVE_SENTINEL';
  const rows = evaluatePreflight(source);
  assert.ok(rows.some(row => row.status === 'FAIL'));
  assert.ok(!JSON.stringify(rows).includes('SENSITIVE_SENTINEL'));
});

test('missing Blueprint noindex entry is safe when launcher forces false', () => {
  const source = good();
  source.blueprint = source.blueprint.replace('      - key: WEBSITE_INDEXABLE\n        value: "false"\n', '');
  assert.deepEqual(failures(source), []);
});

test('duplicate environment keys are refused', () => {
  const source = good(); source.blueprint += '      - key: MAIL_PROVIDER\n        value: none\n';
  assert.ok(failures(source).includes('blueprint'));
});
