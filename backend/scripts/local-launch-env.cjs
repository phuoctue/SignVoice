const { readFileSync } = require('node:fs');
const { parse } = require('dotenv');
const { isAtlasMongoUri, localMongoClient } = require('../dist/config/local-mongo.js');

function inspectLocalConfig(file) {
  let config;
  try {
    config = parse(readFileSync(file));
  } catch {
    return { error: 'unreadable' };
  }
  const get = key => process.env[key] ?? config[key];
  const isProduction = value => value?.trim().toLowerCase() === 'production';
  if (isProduction(process.env.NODE_ENV) || isProduction(config.NODE_ENV)) {
    return { error: 'production' };
  }

  const required = ['MONGODB_URI', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'];
  if (get('SESSION_CHAIN_MODE') === 'enforcement') {
    required.push('SESSION_CHAIN_TRANSITION_ID', 'SESSION_CHAIN_POLICY_VERSION',
      'SESSION_CHAIN_DIGEST', 'SESSION_CHAIN_WINDOW_MS', 'SESSION_CHAIN_CLOCK_BUDGET_MS');
  }
  const missing = required.filter(key => !get(key)?.trim());
  if (missing.length) return { missing };

  const uri = get('MONGODB_URI');
  const atlas = process.argv.includes('--allow-atlas') && isAtlasMongoUri(uri);
  if (!atlas) {
    try {
      localMongoClient(uri);
    } catch {
      return { error: 'mongo' };
    }
  }
  const defaults = {
    SESSION_CHAIN_MODE: 'compat',
    SESSION_CHAIN_CONTROL_DB: 'signvoice_local_control',
    SESSION_CHAIN_CONTROL_COLLECTION: 'transitions',
  };
  return { atlas, defaults: Object.fromEntries(Object.entries(defaults).filter(([key]) => !get(key))) };
}

console.log(JSON.stringify(inspectLocalConfig(process.argv[2])));
