import { isIP } from 'node:net';
import { mongo } from 'mongoose';

function isLoopback(host?: string): boolean {
  return host === 'localhost' || host === '::1' ||
    (!!host && isIP(host) === 4 && host.startsWith('127.'));
}

export function localMongoClient(uri: string, options?: mongo.MongoClientOptions): mongo.MongoClient {
  try {
    if (!uri.startsWith('mongodb://')) throw new Error();
    const client = new mongo.MongoClient(uri, options);
    const { hosts, proxyHost } = client.options;
    if (!hosts?.length || proxyHost || !hosts.every(({ host }) => isLoopback(host))) throw new Error();
    return client;
  } catch {
    // Driver errors may include credentials.
    throw new Error('MONGODB_URI must be a valid mongodb:// URI with only loopback hosts and no SOCKS proxy');
  }
}

export function isAtlasMongoUri(uri: string): boolean {
  try {
    const { srvHost, tls, proxyHost } = new mongo.MongoClient(uri).options;
    return !!srvHost?.toLowerCase().endsWith('.mongodb.net') && tls === true && !proxyHost;
  } catch {
    return false;
  }
}

export function isAllowedAtlasHost(uri: string, allowed: string | undefined): boolean {
  const normalize = (host: string) => host.trim().toLowerCase().replace(/\.$/, '');
  try {
    const { srvHost } = new mongo.MongoClient(uri).options;
    return !!allowed?.trim() && !!srvHost && normalize(srvHost) === normalize(allowed);
  } catch {
    return false;
  }
}

export function isTestMongoDatabase(name: string): boolean {
  return /^signvoice_test(?:_[a-z0-9_]+)?$/i.test(name);
}

// The shared Atlas test cluster accepts exactly one database, matching the test launcher.
export function isTestAtlasDatabase(name: string): boolean {
  return name === 'signvoice_test';
}

export async function checkLocalReplicaSet(uri: string): Promise<void> {
  const client = localMongoClient(uri, { directConnection: true, serverSelectionTimeoutMS: 3000 });
  try {
    const hello = await client.db('admin').command({ hello: 1 });
    if (hello.setName !== 'rs0' || hello.isWritablePrimary !== true ||
        !Array.isArray(hello.hosts) || hello.hosts.length === 0) {
      throw new Error();
    }
    localMongoClient(`mongodb://${hello.hosts.join(',')}/admin`);
  } catch {
    throw new Error('Local MongoDB replica set rs0 must have a writable primary and loopback members.');
  } finally {
    await client.close();
  }
}
