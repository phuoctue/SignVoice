import assert from "node:assert/strict";
import test from "node:test";
import * as data from "./(app)/app/tu-dien/bo-suu-tap/collection-data.ts";

const code = "a".repeat(32);

test("canonical public links round-trip while legacy links remain supported", () => {
  assert.equal(data.sharedCode(`https://example.invalid/bo-suu-tap/chia-se/${code}`), code);
  assert.equal(data.publicCollectionHref(code), `/bo-suu-tap/chia-se/${code}`);
  for (const path of [`/#/collections/shared/${code}`, `/app/tu-dien/bo-suu-tap/chia-se/${code}`]) {
    assert.equal(data.sharedCode(`https://example.invalid${path}`), code);
  }
  for (const path of [`/bo-suu-tap/chia-se/${code}/extra`, `/bo-suu-tap/chia-se/${code}0`, `javascript:/bo-suu-tap/chia-se/${code}`]) {
    assert.equal(data.sharedCode(path), undefined);
  }
});

test("share settings decode the actual partial API response including revocation", () => {
  assert.deepEqual(data.decodeCollectionSharing({shared:true,shareCode:code,discoverable:true,discoveryRequested:true}), {shareCode:code,discovery:true});
  assert.deepEqual(data.decodeCollectionSharing({shared:false,shareCode:"",discoverable:false,discoveryRequested:false}), {shareCode:undefined,discovery:false});
  assert.equal(data.decodeCollectionSharing({shareCode:"bad",discoveryRequested:false}), undefined);
  assert.equal(data.decodeCollectionSharing({shareCode:code,discoveryRequested:"false"}), undefined);
});
