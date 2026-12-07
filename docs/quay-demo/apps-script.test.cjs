const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const test = require('node:test');

function fixture() {
  const properties = new Map([['SECRET', 'test-secret'], ['ROOT_FOLDER_ID', 'root']]);
  const folders = new Map(), files = new Map();
  let reads = 0, released = 0;
  const iterator = values => { let i = 0; return { hasNext: () => i < values.length, next: () => values[i++] }; };
  function folder(id, name, parent) {
    const item = {
      name, parent, children: [], getId: () => id, isTrashed: () => false,
      getParents: () => iterator(parent ? [parent] : []),
      getFoldersByName: name => iterator(item.children.filter(child => child.name === name)),
      getFiles: () => iterator([...files.values()].filter(file => file.parent === item)),
      createFolder: name => folder(`folder-${folders.size}`, name, item),
      createFile: blob => {
        const file = { blob, parent: item, trashed: false, isTrashed: () => file.trashed, getName: () => blob.name, getMimeType: () => blob.mimeType, getBlob: () => ({ getBytes: () => blob.bytes }), getId: () => 'saved-file', getParents: () => iterator([item]), setTrashed: value => { file.trashed = value; } };
        files.set('saved-file', file); return file;
      },
    };
    folders.set(id, item); parent?.children.push(item); return item;
  }
  const root = folder('root', 'video demo');
  const person = folder('person', 'Thành Danh', root);
  const outsider = { trashed: false, getParents: () => iterator([folder('outside', 'Other')]), setTrashed(value) { this.trashed = value; } };
  files.set('outside-file', outsider);
  const context = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: key => properties.get(key) }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: text => ({ setMimeType: () => JSON.parse(text) }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (_, text) => [...createHash('sha256').update(text).digest()],
      base64Decode: data => [...Buffer.from(data, 'base64')], newBlob: (bytes, mimeType, name) => ({ bytes, mimeType, name }),
      base64Encode: bytes => Buffer.from(bytes).toString('base64'),
    },
    DriveApp: { getFolderById: id => { reads++; if (!folders.has(id)) throw new Error(); return folders.get(id); }, getFileById: id => { reads++; if (!files.has(id)) throw new Error(); return files.get(id); } },
    LockService: { getScriptLock: () => ({ waitLock() {}, hasLock: () => true, releaseLock: () => { released++; } }) },
  };
  runInNewContext(readFileSync(`${__dirname}/apps-script.gs`, 'utf8'), context);
  return { call: body => context.doPost({ postData: { contents: JSON.stringify(body) } }), properties, files, root, person, outsider, reads: () => reads, released: () => released };
}
const save = { action: 'save', secret: 'test-secret', person: 'Thành Danh', word: 'ô tô', name: 'take.webm', mimeType: 'video/webm', data: 'GkXfow==' };

test('get returns only video bytes within ROOT and never the secret', () => {
  const f = fixture(); f.call(save);
  const get = {action: 'get', secret: save.secret, id: 'saved-file'};
  assert.deepEqual(f.call(get), {ok: true, mimeType: save.mimeType, data: save.data});
  for (const extra of [{id: 'outside-file'}, {id: '../bad'}, {id: 'missing'}, {secret: 'wrong'}]) {
    assert.deepEqual(f.call({...get, ...extra}), {ok: false});
  }
  f.call({action: 'trash', secret: save.secret, id: 'saved-file'});
  assert.deepEqual(f.call(get), {ok: false});
  f.properties.delete('ROOT_FOLDER_ID');
  assert.deepEqual(f.call(get), {ok: false});
});

test('bad secrets and malformed bodies return only ok:false without touching Drive', () => {
  const f = fixture();
  for (const secret of ['', 'test-secreu', 'test-secret-longer', null]) assert.equal(f.call({ ...save, secret }).ok, false);
  assert.equal(f.call(null).ok, false);
  assert.equal(f.reads(), 0);
});
test('save reuses the exact person folder under configured ROOT and creates word folder', () => {
  const f = fixture();
  const result = f.call(save);
  assert.equal(result.ok, true);
  assert.equal(result.id, 'saved-file');
  assert.equal(f.root.children.length, 1);
  assert.equal(f.person.children[0].name, 'ô tô');
  assert.equal(f.files.get('saved-file').blob.mimeType, 'video/webm');
  assert.equal(f.released(), 1);
  f.call(save);
  assert.equal(f.person.children.length, 1);
});
test('trash accepts descendants of ROOT, rejects outside files, and fails closed without ROOT', () => {
  const f = fixture(); f.call(save);
  assert.equal(f.call({ action: 'trash', secret: save.secret, id: 'saved-file' }).ok, true);
  assert.equal(f.files.get('saved-file').trashed, true);
  assert.equal(f.call({ action: 'trash', secret: save.secret, id: 'outside-file' }).ok, false);
  assert.equal(f.outsider.trashed, false);
  f.properties.delete('ROOT_FOLDER_ID');
  assert.equal(f.call(save).ok, false);
});

test('sample uses the secret and reads existing sample folders without creating any', () => {
  const f = fixture();
  const sample = { action: 'sample', secret: save.secret, word: 'ô tô', index: 1 };
  assert.deepEqual(f.call(sample), { ok: false, missing: true });
  assert.equal(f.root.children.length, 1);
  const samples = f.root.createFolder('_Video mẫu');
  assert.deepEqual(f.call(sample), { ok: false, missing: true });
  assert.equal(samples.children.length, 0);
  const word = samples.createFolder('ô tô');
  word.createFile({ name: '1.mp4', mimeType: 'video/mp4', bytes: [0, 255, 42] });
  assert.deepEqual(f.call(sample), { ok: true, mimeType: 'video/mp4', data: 'AP8q' });
  assert.deepEqual(f.call({ ...sample, index: 2 }), { ok: false, missing: true });
  const before = f.reads();
  for (const index of [0, 4, 1.5, '1']) assert.deepEqual(f.call({ ...sample, index }), { ok: false });
  assert.deepEqual(f.call({ ...sample, secret: 'wrong' }), { ok: false });
  assert.equal(f.reads(), before);
});
