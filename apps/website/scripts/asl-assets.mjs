import { cp, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
const require = createRequire(import.meta.url);
const publicRoot = resolve(import.meta.dirname, "../public/asl/vendor");
const media = dirname(require.resolve("@mediapipe/tasks-vision"));
await mkdir(join(publicRoot, "mediapipe/wasm"), { recursive: true });
for (const name of ["vision_wasm_internal.js", "vision_wasm_internal.wasm", "vision_wasm_nosimd_internal.js", "vision_wasm_nosimd_internal.wasm"]) {
  await cp(join(media, "wasm", name), join(publicRoot, "mediapipe/wasm", name));
}
const ort = dirname(require.resolve("onnxruntime-web/wasm"));
await mkdir(join(publicRoot, "ort"), { recursive: true });
for (const name of ["ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"]) {
  await cp(join(ort, name), join(publicRoot, "ort", name));
}
