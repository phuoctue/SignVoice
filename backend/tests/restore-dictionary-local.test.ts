import assert from 'node:assert/strict';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { test } from 'vitest';

const { localTarget, publicEntry, verifyBackup } = require('../scripts/restore-dictionary-local.cjs');

test('accepts only a single loopback rs0 target in a local database', () => {
  const base = 'mongodb://127.0.0.1:37423/signvoice?replicaSet=rs0';
  assert.deepEqual(localTarget({ MONGODB_URI: base }), {
    host: '127.0.0.1', port: 37423, database: 'signvoice',
  });
  for (const uri of [
    'mongodb+srv://local.example/signvoice',
    'mongodb://db.example:27017/signvoice?replicaSet=rs0',
    'mongodb://127.0.0.1,db.example/signvoice',
    'mongodb://127.0.0.1/signvoice_prod',
    'mongodb://127.0.0.1/signvoice?proxyHost=db.example',
    'mongodb://account:password@127.0.0.1/signvoice',
    'mongodb://127.0.0.1:65536/signvoice',
  ]) {
    assert.throws(() => localTarget({ MONGODB_URI: uri }), /loopback/);
  }
  assert.throws(() => localTarget({ NODE_ENV: 'production', MONGODB_URI: base }), /production/);
});

test('keeps published dictionary fields and only same-origin managed media', () => {
  const id = 'b'.repeat(64);
  const document = {
    _id: 'entry', categoryId: 'original', status: 'PUBLISHED', word: 'Xin chào', definition: 'Lời chào',
    videoUrl: `https://example.test/sign-media/${id}.mp4`,
    thumbnailUrl: `/sign-media/${id}-1.jpg`,
    imageUrls: [`https://example.test/sign-media/${id}-2.jpg`, `/x/../sign-media/${id}-1.jpg`, 'https://other.test/picture.jpg'],
    createdBy: 'private user ref', lastModifiedBy: 'private user ref', auditData: 'private',
  };
  assert.deepEqual(publicEntry(document, 'local'), {
    _id: 'entry', categoryId: 'local', status: 'PUBLISHED', word: 'Xin chào', definition: 'Lời chào',
    videoUrl: `/sign-media/${id}.mp4`,
    thumbnailUrl: `/sign-media/${id}-1.jpg`,
    imageUrls: [`/sign-media/${id}-2.jpg`],
  });
});

test('rejects tampered ciphertext or a wrong authentication key', () => {
  const key = randomBytes(32);
  const ciphertext = Buffer.from('fixture');
  const manifest = {
    outcome: 'succeeded', database: 'signvoice', ciphertextBytes: ciphertext.length,
    ciphertextSha256: createHash('sha256').update(ciphertext).digest('hex'),
    hmacSha256: createHmac('sha256', key).update(ciphertext).digest('hex'),
  };
  assert.doesNotThrow(() => verifyBackup(manifest, ciphertext, key));
  assert.throws(() => verifyBackup(manifest, Buffer.from('altered'), key), /authentication/);
  assert.throws(() => verifyBackup(manifest, ciphertext, randomBytes(32)), /authentication/);
});
