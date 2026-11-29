// Independent Node decoder + existing camera-proto JS DTW; never serves templates.
import { strict as assert } from 'node:assert';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';

const fixturePath = process.argv[2];
const { distance } = await import(pathToFileURL(process.argv[3]).href);
const fixture = JSON.parse(await readFile(fixturePath, 'utf8'));
const refs = fixture.references.map(frames => Float32Array.from(frames.flat()));
const distances = refs.map(ref => distance(refs[0], ref, fixture.frames, fixture.dimensions));
const maxDifference = Math.max(...distances.map((value, index) => Math.abs(value - fixture.distances[index])));
assert.ok(maxDifference <= 1e-5, `Python/JS DTW difference: ${maxDifference}`);
let decodedValues = 0;
for (const record of fixture.templates) {
  const template = JSON.parse(await readFile(join(dirname(fixturePath), record.path), 'utf8'));
  assert.equal(template.features.encoding, 'gzip-base64-int16-le');
  assert.equal(template.mask.encoding, 'base64-bitset-lsb0');
  const packed = gunzipSync(Buffer.from(template.features.data, 'base64'));
  const mask = Buffer.from(template.mask.data, 'base64');
  const observed = Buffer.from(template.observedMask.data, 'base64');
  assert.equal(mask.length, Math.ceil(template.frames * template.dimensions / 8));
  assert.equal(packed.length, record.validCount * 2);
  let offset = 0;
  for (let index = 0; index < record.decoded.length; index++) {
    const valid = (mask[index >> 3] >> (index & 7)) & 1;
    const directlyObserved = (observed[index >> 3] >> (index & 7)) & 1;
    assert.ok(!directlyObserved || valid);
    if (!valid) {
      assert.equal(record.decoded[index], null);
      continue;
    }
    assert.equal(packed.readInt16LE(offset * 2) / template.features.scale, record.decoded[index]);
    offset++;
  }
  assert.equal(offset, template.features.count);
  decodedValues += offset;
}
const result = { status: 'PASS', videos: refs.length, maxPythonJsDtwDifference: maxDifference,
  validInt16ValuesDecoded: decodedValues, maskedCoordinatesPreserved: true };
await writeFile(join(dirname(fixturePath), 'golden-js-report.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result));
