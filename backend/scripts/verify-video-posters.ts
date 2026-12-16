/** Offline local-store invariant; no database connection or publication claim. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync, readdirSync} from 'node:fs';
import path from 'node:path';
import {availableTopicImage} from '../src/services/learning.service';

const root = path.resolve(__dirname, '../..');
const media = path.join(root, '.runtime/sign-library-media');
const manifest = JSON.parse(readFileSync(path.join(root, 'docs/active/video-posters/missing-frames.json'), 'utf8')) as {
  frames_written: number; bytes_written: number; files: {name: string; bytes: number; sha256: string}[];
};
assert.equal(manifest.files.length, manifest.frames_written);
assert.equal(new Set(manifest.files.map(file => file.name)).size, manifest.files.length);
let bytes = 0;
for (const file of manifest.files) {
  assert.match(file.name, /^[a-f0-9]{64}-[1-5]\.jpg$/);
  const data = readFileSync(path.join(media, file.name));
  assert.equal(data.length, file.bytes);
  assert.equal(createHash('sha256').update(data).digest('hex'), file.sha256);
  assert.equal(data.subarray(0, 2).toString('hex'), 'ffd8');
  bytes += data.length;
}
assert.equal(bytes, manifest.bytes_written);
const videos = readdirSync(media).filter(file => /^[a-f0-9]{64}\.mp4$/.test(file));
assert.ok(videos.length > 0);
const missing = videos.filter(file => !availableTopicImage({videoUrl: '/sign-media/' + file}));
assert.deepEqual(missing, []);
console.log(JSON.stringify({localVideos: videos.length, videosWithoutCover: missing.length,
  verifiedGeneratedFrames: manifest.files.length, verifiedBytes: bytes,
  scope: 'Every local managed video as a video-only entry; live publication/catalog not queried'}));
