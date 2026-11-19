const { spawnSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { isIP } = require('node:net');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { parse } = require('dotenv');
const { mongo } = require('mongoose');

class SetupError extends Error {}

const options = { directConnection: true, serverSelectionTimeoutMS: 1500, timeoutMS: 2500 };
const setName = 'rs0';
const isLoopback = host => host === 'localhost' || host === '::1' || (isIP(host ?? '') === 4 && host.startsWith('127.'));

function readTarget(file, testEnvironment) {
  let uri;
  let target;
  try {
    uri = parse(readFileSync(file)).MONGODB_URI;
    target = new mongo.MongoClient(uri).options;
  } catch {
    throw new SetupError('MONGODB_URI is missing or invalid in the selected configuration file.');
  }
  if (!target.dbName || /^(admin|config|local)$/i.test(target.dbName) ||
      (testEnvironment && target.dbName !== 'signvoice_test')) {
    throw new SetupError('MONGODB_URI must name a development database (signvoice_test for the test environment).');
  }
  const [address] = target.hosts;
  if (!uri.startsWith('mongodb://') || target.hosts.length !== 1 || !isLoopback(address?.host) || target.proxyHost) {
    throw new SetupError('Local MONGODB_URI must use one loopback MongoDB host without a SOCKS proxy.');
  }
  if (target.replicaSet && target.replicaSet !== setName) {
    throw new SetupError('Local MONGODB_URI requires replica set rs0.');
  }
  return { uri, host: address.host, port: address.port, replicaSet: target.replicaSet };
}

async function waitForPrimary(client, { allowStandalone = false, initiate } = {}) {
  const admin = client.db('admin');
  const deadline = Date.now() + 35000;
  do {
    let hello;
    try {
      hello = await admin.command({ hello: 1 });
    } catch (error) {
      if (!(error instanceof mongo.MongoServerSelectionError || error instanceof mongo.MongoNetworkError ||
            error instanceof mongo.MongoOperationTimeoutError)) throw error;
    }
    if (hello?.setName && hello.setName !== setName) throw new SetupError('MongoDB is running a different replica set.');
    if (hello?.isreplicaset && !hello.setName && initiate) {
      try {
        await admin.command({ replSetInitiate: { _id: setName, members: [{ _id: 0, host: initiate }] } });
      } catch (error) {
        if (error.code !== 23) throw error;
      }
    }
    if (hello?.isWritablePrimary) {
      if (hello.setName === setName) {
        const members = [...(hello.hosts ?? []), ...(hello.passives ?? []), ...(hello.arbiters ?? [])];
        if (members.length && members.every(member => {
          const { hosts } = new mongo.MongoClient(`mongodb://${member}/admin`).options;
          return hosts.length === 1 && isLoopback(hosts[0].host);
        })) return;
        throw new SetupError('MongoDB rs0 members must all use loopback addresses.');
      }
      if (allowStandalone && !hello.msg) return;
      throw new SetupError('MongoDB is running without the required replica set rs0.');
    }
    await delay(250);
  } while (Date.now() < deadline);
  const expected = allowStandalone ? 'a writable mongod' : 'a writable mongod in replica set rs0';
  throw new SetupError(`The loopback listener did not respond as ${expected}. Check the MongoDB log in .runtime.`);
}

async function main(action, file, ...flags) {
  const testEnvironment = flags.includes('--test');
  const refresh = flags.includes('--refresh-seed');
  if (refresh && (testEnvironment || !flags.includes('--seed'))) {
    throw new SetupError('RefreshSeed requires Seed in local development mode.');
  }
  const target = readTarget(file, testEnvironment);
  if (action === 'target') {
    console.log(JSON.stringify({ host: target.host, port: target.port }));
    return;
  }
  if (!flags.includes(`--port=${target.port}`)) throw new SetupError('MONGODB_URI port changed during startup. Run the launcher again.');
  if (action === 'init') {
    const address = `127.0.0.1:${target.port}`;
    const bootstrap = new mongo.MongoClient(`mongodb://${address}/admin`, options);
    try { await waitForPrimary(bootstrap, { initiate: address }); }
    finally { await bootstrap.close(); }
  }
  const client = new mongo.MongoClient(target.uri, options);
  let seedArgs = [];
  try {
    await waitForPrimary(client, { allowStandalone: testEnvironment && target.port !== 27017 && !target.replicaSet });
    if (testEnvironment) return;
    const entry = await client.db().collection('dictionary_entries').findOne({}, { projection: { _id: 1 } });
    if (entry && !refresh) return;
    if (entry) seedArgs = ['--refresh'];
    if (!flags.includes('--seed')) {
      console.log('EMPTY');
      return;
    }
  } finally {
    await client.close();
  }
  const seed = spawnSync(process.execPath, [require.resolve('tsx/cli'), path.join(__dirname, 'seed-local-dictionary.ts'), ...seedArgs], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, NODE_ENV: 'development', MONGODB_URI: target.uri },
    stdio: 'inherit',
  });
  if (seed.status !== 0) throw new SetupError('Local dictionary seed failed.');
}

main(...process.argv.slice(2)).catch(error => {
  console.error(error instanceof SetupError ? error.message : 'Local MongoDB setup failed. Check the selected configuration and the MongoDB log in .runtime.');
  process.exitCode = 1;
});
