const path = require('node:path');
const { existsSync } = require('node:fs');
const envFile = path.join(__dirname, '.env.production.local');
if (!existsSync(envFile)) throw new Error('Missing backend/.env.production.local; production startup refused');
process.env.SIGNVOICE_ENV_FILE = envFile;
process.env.PORT = '3001';
process.env.NODE_ENV = 'production';
process.env.NEXT_PROXY_ENABLED = 'true';
const websitePort = 3005;
process.env.NEXT_PROXY_ORIGIN = `http://127.0.0.1:${websitePort}`;
// Supply PUBLIC_ORIGIN from your own tunnel; never reuse another machine's URL.
process.env.PUBLIC_ORIGIN ||= 'http://localhost:3001';

require('./dist/config/env.js').validateEnv();
const { startWebsite } = require('./scripts/test-website.cjs');
startWebsite(path.resolve(__dirname, '..'), websitePort, 3001, process.env.PUBLIC_ORIGIN)
  .then(async stopWebsite => {
    try { await require('./dist/server.js').startServer(); }
    catch (error) { stopWebsite(); throw error; }
  })
  .catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
