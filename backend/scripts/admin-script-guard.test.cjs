const assert = require('node:assert/strict');
const {test} = require('node:test');
const {validateAdminScriptEnvironment} = require('./admin-script-guard.cjs');
const base = {NODE_ENV: 'development', MONGODB_URI: 'mongodb://127.0.0.1/signvoice_test_guard',
  ADMIN_EMAIL: 'fixture@example.invalid', ADMIN_PASSWORD: 'Fixture-long-password-42!'};

test('test DB accepts explicit credentials without connecting', () => {
  assert.deepEqual(validateAdminScriptEnvironment(base, []), {email: base.ADMIN_EMAIL, password: base.ADMIN_PASSWORD});
});
for (const [label, patch, args = []] of [
  ['production', {NODE_ENV: 'production'}, ['--allow-local-dev']],
  ['Render', {DEPLOY_TARGET: 'render-prod'}],
  ['missing email', {ADMIN_EMAIL: ''}],
  ['missing password', {ADMIN_PASSWORD: ''}],
  ['weak password', {ADMIN_PASSWORD: 'Admin123!'}],
  ['non-test DB', {MONGODB_URI: 'mongodb://127.0.0.1/signvoice'}],
  ['remote non-test DB despite flag', {MONGODB_URI: 'mongodb+srv://fixture:fake@cluster0.mkxvifd.mongodb.net/signvoice'}, ['--allow-local-dev']],
  ['remote proxy', {MONGODB_URI: base.MONGODB_URI + '?proxyHost=127.0.0.1'}],
  ['remote test DB without opt-in', {MONGODB_URI: 'mongodb+srv://fixture:fake@cluster.example.mongodb.net/signvoice_test'}],
]) {
  test(`refuses ${label} without disclosing credentials`, () => {
    assert.throws(() => validateAdminScriptEnvironment({...base, ...patch}, args), error => {
      assert.doesNotMatch(error.message, /Fixture-long-password|fixture:fake|mongodb:/);
      return true;
    });
  });
}
test('local development DB requires the explicit local-only flag', () => {
  assert.equal(validateAdminScriptEnvironment({...base, MONGODB_URI: 'mongodb://localhost/signvoice'}, ['--allow-local-dev']).email, base.ADMIN_EMAIL);
});

for (const script of ['create-admin.ts', 'seed.ts']) {
  test(`${script} exits before any production connection and does not print credentials`, () => {
    const {spawnSync} = require('node:child_process');
    const {mkdtempSync,writeFileSync,rmSync} = require('node:fs');
    const path = require('node:path');
    const dir = mkdtempSync(path.join(require('node:os').tmpdir(), 'signvoice-admin-guard-'));
    writeFileSync(path.join(dir,'dummy-config'),'');
    try {
      const system=Object.fromEntries(Object.entries(process.env).filter(([key])=>/^(SYSTEMROOT|WINDIR|COMSPEC|PATH|PATHEXT|TEMP|TMP|USERPROFILE|LOCALAPPDATA|APPDATA)$/i.test(key)));
      const result=spawnSync(process.execPath,['--require','tsx/cjs',path.join(__dirname,script)],{
        env:{...system,...base,NODE_ENV:'production',SIGNVOICE_ENV_FILE:path.join(dir,'dummy-config')},encoding:'utf8',timeout:5000,windowsHide:true,
      });
      assert.equal(result.status,1,result.stderr);
      assert.doesNotMatch(result.stdout+result.stderr,/Fixture-long-password|fixture@example/);
    } finally {rmSync(dir,{recursive:true,force:true});}
  });
}
