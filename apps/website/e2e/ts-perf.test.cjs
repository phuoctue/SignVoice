const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {test} = require('node:test');
const {assertBuildInputs, screens, selectScreens, verifyBuild} = require('./ts-perf.cjs');

test('exact-SHA build guard rejects dirty inputs and validates clean build reuse', () => {
  // Keep fixtures in ignored build output; worktree cleanup removes them after reparse-point checks.
  const output = path.resolve(__dirname, '../.next');
  fs.mkdirSync(output, {recursive: true});
  const repo = fs.mkdtempSync(path.join(output, 'ts-perf-guard-'));
  const git = (...args) => execFileSync('git', args, {cwd: repo, encoding: 'utf8'}).trim();
  const write = (name, value) => {
    const file = path.join(repo, name);
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, value);
  };
  git('init', '--quiet');
  write('.gitignore', '.next/\n.env*\n');
  const tracked = ['apps/website/proxy.ts', 'packages/api-client/src/featured.ts',
    'apps/website/messages/vi.json', 'apps/website/public/icon.svg', 'package.json', 'package-lock.json'];
  for (const name of tracked) write(name, 'original\n');
  git('add', '.');
  git('-c', 'user.name=Guard test', '-c', 'user.email=guard@example.invalid', 'commit', '--quiet', '-m', 'fixture');
  const sha = git('rev-parse', 'HEAD');
  assertBuildInputs(repo, sha);
  const build = {sha, buildId: 'clean-build', cleanInputsVersion: 1};
  verifyBuild(repo, sha, build, 'clean-build');
  for (const name of tracked) {
    write(name, 'dirty\n');
    assert.throws(() => assertBuildInputs(repo, sha), /Build inputs must match HEAD/, `unstaged ${name}`);
    assert.throws(() => verifyBuild(repo, sha, build, 'clean-build'), /Build inputs must match HEAD/, `reuse ${name}`);
    git('add', name);
    assert.throws(() => assertBuildInputs(repo, sha), /Build inputs must match HEAD/, `staged ${name}`);
    git('reset', '--quiet', 'HEAD', '--', name);
    git('checkout', '--', name);
  }
  const route = 'apps/website/app/untracked/page.tsx';
  write(route, 'export default function Page() {}\n');
  assert.throws(() => assertBuildInputs(repo, sha), /Build inputs must match HEAD/, 'untracked route');
  assert.throws(() => verifyBuild(repo, sha, build, 'clean-build'), /Build inputs must match HEAD/, 'reuse with untracked route');
  fs.unlinkSync(path.join(repo, route));
  write('apps/website/.env.production.local', 'NEXT_PUBLIC_EXAMPLE=dirty\n');
  assert.throws(() => assertBuildInputs(repo, sha), /Local Next environment files/, 'ignored build environment');
  fs.unlinkSync(path.join(repo, 'apps/website/.env.production.local'));
  write('apps/website/e2e/perf-baseline/smoke.json', '{}');
  verifyBuild(repo, sha, build, 'clean-build');
  assert.throws(() => verifyBuild(repo, sha, {sha, buildId: 'clean-build'}, 'clean-build'), /Rebuild required/);
  assert.throws(() => verifyBuild(repo, sha, {...build, sha: 'old'}, 'clean-build'), /Build SHA differs/);
  assert.throws(() => verifyBuild(repo, sha, build, 'other-build'), /Build ID differs/);
  assert.throws(() => assertBuildInputs(repo, 'old'), /HEAD changed/);
});

test('optional --screen filter preserves full default and rejects invalid names', () => {
  assert.deepEqual(selectScreens([]), screens);
  assert.deepEqual(selectScreens(['--reuse-build', '--smoke']), screens);
  assert.deepEqual(selectScreens(['--screen=teacher']).map(row => row[0]), ['teacher']);
  assert.deepEqual(selectScreens(['--screen', 'teacher', '--screen=prepare,teacher']).map(row => row[0]), ['teacher', 'prepare']);
  assert.throws(() => selectScreens(['--screen']), /Missing value for --screen/);
  assert.throws(() => selectScreens(['--screen=']), /Missing value for --screen/);
  assert.throws(() => selectScreens(['--screen', '--reuse-build']), /Missing value for --screen/);
  assert.throws(() => selectScreens(['--screen=unknown']), /Unknown --screen "unknown"/);
});
