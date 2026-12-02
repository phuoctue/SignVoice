const path = require('node:path');
const backend = path.resolve(__dirname, '../../../backend');
const fs = require('node:fs');
const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'v49-proxy-'));
process.env.SIGNVOICE_ENV_FILE = path.join(dir, '.env');
fs.writeFileSync(process.env.SIGNVOICE_ENV_FILE, '');
process.on('exit', () => { fs.unlinkSync(process.env.SIGNVOICE_ENV_FILE); fs.rmdirSync(dir); });
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/signvoice_v49_unused';
process.env.NODE_ENV = 'test';
require('node:module').createRequire(path.join(backend, 'package.json'))('tsx/cjs');
const express = require(path.join(backend, 'node_modules/express'));
const {createNextPublicProxy} = require(path.join(backend, 'src/next-public-proxy.ts'));
const app = express();
app.use(createNextPublicProxy(new URL('http://127.0.0.1:3198'), ['http://127.0.0.1:3199']));
app.listen(3199, '127.0.0.1', () => console.log('V49 production proxy with real CSP at 3199'));

