import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
globalThis.importScripts=()=>{};
globalThis.location=new URL('http://localhost/worker.js');
globalThis.OffscreenCanvas=class { getContext(){return {fillRect(){}};} };
globalThis.fetch=async url=>new Response(readFileSync(new URL(`../../public${new URL(url).pathname}`,import.meta.url)));
const replies=[],warnings=[];
globalThis.postMessage=r=>replies.push(r);
console.warn=(...args)=>warnings.push(args.join(' '));
const shim=`data:text/javascript,${encodeURIComponent(`
export const FilesetResolver={forVisionTasks:async()=>({wasmLoaderPath:'vision_wasm_internal.js',wasmBinaryPath:'vision_wasm_internal.wasm'})};
const create=async(_files,options)=>{if(options.baseOptions.delegate==='GPU')throw Error('WebGL context creation failed: test');return {detectForVideo(){return {landmarks:[],handedness:[]};},close(){}};};
export const HandLandmarker={createFromOptions:create},PoseLandmarker={createFromOptions:create};`)} `;
const hook=registerHooks({resolve(specifier,context,next){return specifier==='@mediapipe/tasks-vision'?{url:shim.trim(),shortCircuit:true}:next(specifier,context);}});
try {
  await import('../../lib/sign-practice/capture/landmark-worker.ts');
  await globalThis.onmessage({data:{id:1,type:'init'}});
  assert.equal(replies.at(-1).type,'ready',JSON.stringify(replies.at(-1)));
  assert.equal(replies.at(-1).ready.delegate,'CPU');
  assert.ok(warnings.some(w=>w.includes('WebGL context creation failed: test')), 'GPU exception must not be swallowed');
}finally{hook.deregister();}
