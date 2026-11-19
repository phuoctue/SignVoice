const assert = require('node:assert/strict');
const { localMongoClient } = require('../src/config/local-mongo.ts');
const { ObjectId } = require('mongodb');

const seedOwner = 'signvoice-local-dictionary';
const id = number => new ObjectId(`51a110ca1d1c7${number.toString(16).padStart(11, '0')}`);

async function run() {
  const [phase, port] = process.argv.slice(2);
  assert.match(port, /^\d+$/);
  const client = localMongoClient(`mongodb://127.0.0.1:${port}/signvoice?replicaSet=rs0`);
  try {
    await client.connect();
    const entries = client.db().collection('dictionary_entries');
    const categories = client.db().collection('categories');
    if (phase === 'prepare') {
      assert.equal(await entries.countDocuments({ signVoiceLocalSeed: seedOwner }), 30);
      assert.equal(await categories.countDocuments({ signVoiceLocalSeed: seedOwner }), 3);
      await categories.updateOne({ _id: id(1) }, {
        $set: { name: 'Mẫu local · Giao tiếp' }, $unset: { signVoiceLocalSeed: '' },
      });
      await entries.updateOne({ _id: id(15) }, {
        $set: { word: 'Mẫu local · Nhờ giúp', definition: 'Mục từ minh hoạ local cho “Nhờ giúp”.', viewCount: 71 },
        $unset: { signVoiceLocalSeed: '', notes: '' },
      });
      await entries.updateOne({ _id: id(11) }, { $set: { definition: 'Marked outdated fixture.' } });
      await entries.updateOne({ _id: id(12) }, {
        $set: { definition: 'A customized legacy fixture.' }, $unset: { signVoiceLocalSeed: '' },
      });
      await entries.updateOne({ _id: id(13) }, {
        $set: { createdBy: new ObjectId(), definition: 'A separate record at the reserved ID.' },
        $unset: { signVoiceLocalSeed: '' },
      });
      await entries.insertOne({ word: 'An unrelated entry', definition: 'Unchanged content.' });
      return;
    }
    assert.equal(phase, 'verify');
    const legacy = await entries.findOne({ _id: id(15) });
    assert.equal(legacy.word, 'Giúp đỡ');
    assert.ok(legacy.notes);
    assert.equal(legacy.viewCount, 71);
    assert.equal(legacy.signVoiceLocalSeed, seedOwner);
    assert.equal((await categories.findOne({ _id: id(1) })).name, 'Giao tiếp');
    assert.notEqual((await entries.findOne({ _id: id(11) })).definition, 'Marked outdated fixture.');
    assert.equal((await entries.findOne({ _id: id(12) })).definition, 'A customized legacy fixture.');
    assert.equal((await entries.findOne({ _id: id(13) })).definition, 'A separate record at the reserved ID.');
    assert.equal((await entries.findOne({ word: 'An unrelated entry' })).definition, 'Unchanged content.');
    assert.equal(await entries.countDocuments(), 31);
  } finally {
    await client.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
