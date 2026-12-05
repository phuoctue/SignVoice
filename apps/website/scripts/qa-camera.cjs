const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {spawn} = require('node:child_process');

function cameraArgs(env, file) {
  if (!['development', 'test'].includes(env.NODE_ENV)) throw new Error('QA camera requires NODE_ENV=development or test.');
  const target = new URL(env.F4_QA_ORIGIN || 'http://127.0.0.1:4241');
  if (target.origin !== 'http://127.0.0.1:4241' || target.username || target.password) throw new Error('QA camera only targets the isolated F4 stack on 127.0.0.1:4241.');
  const args = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'];
  if (file) {
    const source = path.resolve(file);
    if (path.extname(source).toLowerCase() !== '.y4m' || !fs.statSync(source).isFile()) throw new Error('Use a local Y4M recording of the matching sign.');
    args.push(`--use-file-for-fake-video-capture=${source}`);
  }
  return [...args, `${target.origin}/app/tu-dien`];
}

module.exports = {cameraArgs};
if (require.main === module) {
  const args = cameraArgs(process.env, process.argv[2]);
  const chrome = process.env.W3_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'signvoice-f4-camera-'));
  const child = spawn(chrome, [`--user-data-dir=${profile}`, ...args], {windowsHide: true, stdio: 'ignore'});
  child.once('error', error => { console.error(error.message); process.exitCode = 1; });
  console.log('Local QA camera input only; no score or progress override. Close this QA Chrome window when finished.');
}
