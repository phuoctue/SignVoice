import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {test} from "node:test";
import {runInNewContext} from "node:vm";
import {picture} from "@signvoice/api-client/featured";
import {topicInitials} from "./(app)/app/tu-dien/learning-hub.ts";
import {GET} from "./sign-media/[file]/route.ts";

const {transformSync} = createRequire(import.meta.url)("next/dist/build/swc");
const topicPhotoCompiled = transformSync(
  readFileSync(new URL("./(app)/app/tu-dien/topic-photo.tsx", import.meta.url), "utf8"),
  {
    jsc: {target: "es2022", parser: {syntax: "typescript", tsx: true}, transform: {react: {runtime: "automatic"}}},
    module: {type: "commonjs"},
  },
).code;

type ElementNode = {
  type: unknown;
  key?: unknown;
  props: {
    "data-testid"?: string;
    src?: string;
    unoptimized?: boolean;
    sizes?: string;
    onError?: () => void;
    children?: ElementNode | ElementNode[];
  };
};

type TopicPhotoProps = {
  src?: string;
  title: string;
  orderIndex: number;
  completed?: boolean;
  compact?: boolean;
  avatar?: boolean;
};

function mountTopicPhoto() {
  const slots: unknown[] = [];
  let cursor = 0;
  const ImageStub = Symbol("NextImage");
  const exports = {} as {TopicPhoto: (props: TopicPhotoProps) => ElementNode};
  const jsx = (type: unknown, props: ElementNode["props"], key?: unknown) => ({type, key, props});
  runInNewContext(topicPhotoCompiled, {
    exports,
    require(name: string) {
      if (name === "react/jsx-runtime") return {jsx, jsxs: jsx, Fragment: Symbol("Fragment")};
      if (name === "react") {
        return {
          useState(initial: unknown) {
            const index = cursor++;
            if (!(index in slots)) slots[index] = initial;
            return [
              slots[index],
              (next: unknown) => {
                slots[index] = typeof next === "function" ? (next as (prev: unknown) => unknown)(slots[index]) : next;
              },
            ];
          },
        };
      }
      if (name === "@signvoice/api-client/featured") return {picture};
      if (name === "./learning-hub") return {topicInitials};
      if (name === "next/image") return {__esModule: true, default: ImageStub};
      if (name === "lucide-react") {
        return {
          CheckCircle2: Symbol("CheckCircle2"),
          Heart: Symbol("Heart"),
          Layers: Symbol("Layers"),
          UsersRound: Symbol("UsersRound"),
        };
      }
      throw new Error(`Unexpected import ${name}`);
    },
  });
  return {
    ImageStub,
    render(props: TopicPhotoProps) {
      cursor = 0;
      const tree = exports.TopicPhoto(props);
      const child = Array.isArray(tree.props.children) ? tree.props.children[0] : tree.props.children;
      return {
        testId: tree.props["data-testid"],
        image: child?.type === ImageStub ? child : undefined,
      };
    },
  };
}

test("optimizer source accepts only JPEGs and preserves backend publication checks", async () => {
  const previous = process.env.API_INTERNAL_ORIGIN;
  const originalFetch = globalThis.fetch;
  const file = `${"a".repeat(64)}-2.jpg`;
  let calls = 0;
  try {
    process.env.API_INTERNAL_ORIGIN = "http://127.0.0.1:3003";
    globalThis.fetch = async (url, init) => {
      calls++;
      assert.equal(String(url), `http://127.0.0.1:3003/sign-media/${file}`);
      assert.equal(init?.cache, "no-store");
      assert.equal(init?.redirect, "error");
      assert.equal(init?.headers, undefined);
      return calls === 1 ? new Response(new Uint8Array([255,216,255]), {headers: {
        "Content-Type":"image/jpeg", "Cache-Control":"public, max-age=86400, must-revalidate",
      }}) : new Response(null, {status:404});
    };
    const get = (name: string) => GET(new Request("http://localhost"), {params:Promise.resolve({file:name})});
    assert.equal((await get(`${"a".repeat(64)}.mp4`)).status, 404);
    assert.equal((await get("../private.jpg")).status, 404);
    assert.equal(calls, 0);
    const image = await get(file);
    assert.equal(image.status, 200);
    assert.equal((await image.arrayBuffer()).byteLength, 3);
    assert.match(image.headers.get("cache-control") ?? "", /max-age=86400/);
    assert.equal((await get(file)).status, 404);
    process.env.API_INTERNAL_ORIGIN = "http://untrusted.example";
    assert.equal((await get(file)).status, 503);
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = originalFetch;
    if (previous === undefined) delete process.env.API_INTERNAL_ORIGIN;
    else process.env.API_INTERNAL_ORIGIN = previous;
  }
});

test("TopicPhoto recovers all 60 images when a slow optimizer queue times out with 503", () => {
  const maxActive = 4;
  const upstreamMs = 2_250;
  const queueWaitMs = 30_000;
  const totalImages = 60;

  let optimizerSuccess = 0;
  let optimizerTimeout503 = 0;
  let directRecoveries = 0;
  let visibleImages = 0;

  for (let i = 0; i < totalImages; i++) {
    const src = `/sign-media/${String(i).padStart(64, "a")}-1.jpg`;
    const props: TopicPhotoProps = {src, title: `Chủ đề ${i + 1}`, orderIndex: i + 1, compact: true};
    const card = mountTopicPhoto();
    const initial = card.render(props);
    assert.equal(initial.testId, "topic-card-img-wrap");
    assert.ok(initial.image);
    assert.equal(initial.image.props.src, src);
    assert.equal(initial.image.props.unoptimized, false);

    // Wave index under 4 active optimizer slots (2.25 s each): waves 0..13 wait <= 29.25 s, wave 14 waits 31.5 s > 30 s.
    const queueDelayMs = Math.floor(i / maxActive) * upstreamMs;
    if (queueDelayMs < queueWaitMs) {
      optimizerSuccess++;
      visibleImages++;
      continue;
    }

    // Queue wait timed out (HTTP 503 from /_next/image) -> TopicPhoto retries ONCE with direct unoptimized JPEG.
    optimizerTimeout503++;
    initial.image.props.onError?.();
    const recovered = card.render(props);
    assert.equal(recovered.testId, "topic-card-img-wrap");
    assert.ok(recovered.image);
    assert.equal(recovered.image.props.src, src);
    assert.equal(recovered.image.props.unoptimized, true);
    assert.equal(recovered.image.props.sizes, undefined);
    assert.notEqual(recovered.image.key, initial.image.key);
    directRecoveries++;
    visibleImages++;
  }

  assert.equal(optimizerSuccess, 56);
  assert.equal(optimizerTimeout503, 4);
  assert.equal(directRecoveries, 4);
  assert.equal(visibleImages, 60);
});

test("TopicPhoto retries managed JPEGs at most once before placeholder and skips direct retry for non-managed URLs", () => {
  const managed = `/sign-media/${"b".repeat(64)}-2.jpg`;
  for (const avatar of [false, true]) {
    const card = mountTopicPhoto();
    const props: TopicPhotoProps = {src: managed, title: "Ngạc nhiên", orderIndex: 9, avatar};

    const first = card.render(props);
    assert.equal(first.testId, "topic-card-img-wrap");
    assert.equal(first.image?.props.unoptimized, false);

    // 1st error -> bounded single retry directly against same-origin /sign-media/... JPEG.
    first.image?.props.onError?.();
    const second = card.render(props);
    assert.equal(second.testId, "topic-card-img-wrap");
    assert.equal(second.image?.props.unoptimized, true);
    assert.equal(second.image?.props.src, managed);

    // 2nd error (real 404 on direct JPEG) -> permanent placeholder (no loop).
    second.image?.props.onError?.();
    const fallback = card.render(props);
    assert.equal(fallback.testId, "topic-card-placeholder");
    assert.equal(fallback.image, undefined);

    // Changing src resets stage back to optimized without remounting.
    const nextManaged = `/sign-media/${"c".repeat(64)}-1.jpg`;
    const reset = card.render({...props, src: nextManaged});
    assert.equal(reset.testId, "topic-card-img-wrap");
    assert.equal(reset.image?.props.unoptimized, false);
    assert.equal(reset.image?.props.src, nextManaged);
  }

  // Non-managed paths must never retry direct unoptimized.
  for (const badSrc of [`${managed}?variant=2`, "/other/poster.jpg"]) {
    const card = mountTopicPhoto();
    const props: TopicPhotoProps = {src: badSrc, title: "Không hợp lệ", orderIndex: 1};
    const first = card.render(props);
    assert.equal(first.image?.props.unoptimized, false);
    first.image?.props.onError?.();
    const fallback = card.render(props);
    assert.equal(fallback.testId, "topic-card-placeholder");
    assert.equal(fallback.image, undefined);
  }
});
