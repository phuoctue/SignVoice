const {isIP} = require('node:net');

// Operator tools never provision production accounts; local non-test use needs an explicit opt-in.
function assertAdminScriptTarget(source) {
  if (source.NODE_ENV === 'production' || source.DEPLOY_TARGET) throw new Error('Admin/seed scripts refuse production and cloud deployment targets.');
}
function validateAdminScriptEnvironment(source, args) {
  assertAdminScriptTarget(source);
  let allowed = false;
  try {
    const {mongo} = require('mongoose');
    const {dbName, hosts, srvHost, tls, proxyHost} = new mongo.MongoClient(source.MONGODB_URI).options;
    const loopback = !srvHost && hosts?.length && hosts.every(({host}) =>
      host === 'localhost' || host === '::1' || isIP(host) === 4 && host.startsWith('127.'));
    const localTest = /^signvoice_test(?:_[a-z0-9_]+)?$/i.test(dbName);
    const atlasTest = source.SIGNVOICE_LOCAL_ATLAS === 'true' && tls === true &&
      srvHost?.endsWith('.mongodb.net') && dbName === 'signvoice_test';
    allowed = !proxyHost && (loopback && (localTest || source.NODE_ENV === 'development' &&
      dbName === 'signvoice' && args.includes('--allow-local-dev')) || atlasTest);
  } catch { /* Never expose a URI or driver error. */ }
  if (!allowed) throw new Error('Admin/seed scripts require a test DB, or --allow-local-dev with development and loopback signvoice.');
  const email = source.ADMIN_EMAIL?.trim().toLowerCase(), password = source.ADMIN_PASSWORD;
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('ADMIN_EMAIL is required.');
  if (!password || password.length < 12 || ['admin123456', 'password', 'changeme'].includes(password.toLowerCase())) {
    throw new Error('ADMIN_PASSWORD must be explicit and at least 12 characters.');
  }
  return {email, password};
}
module.exports = {assertAdminScriptTarget, validateAdminScriptEnvironment};
