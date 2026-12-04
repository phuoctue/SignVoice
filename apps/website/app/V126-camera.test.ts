import assert from "node:assert/strict";
import { test } from "node:test";
import { CameraSession } from "../lib/sign-practice/capture/camera-session.ts";

function fixture() {
  const track = Object.assign(new EventTarget(), {readyState:"live",stop(){this.readyState="ended";}});
  const stream = {getTracks:()=>[track],getVideoTracks:()=>[track]} as unknown as MediaStream;
  const video = {pause(){},play:async()=>{},srcObject:null} as unknown as HTMLVideoElement;
  return {stream,video,track,document:Object.assign(new EventTarget(),{hidden:false}),window:new EventTarget()};
}

test("V126 retries a freshly released busy camera twice, then exposes the original error", async () => {
  const mock = fixture();
  let calls=0;
  const error = new DOMException("device busy","NotReadableError");
  const session = new CameraSession({...mock,getUserMedia:async()=>{ calls++; if(calls<3) throw error; return mock.stream; }});
  await session.open();
  assert.equal(calls,3);
  assert.equal(session.state,"ready");
  session.dispose();
  assert.equal(mock.track.readyState,"ended");
  calls=0;
  const busy = new CameraSession({...fixture(),getUserMedia:async()=>{calls++;throw error;}});
  await assert.rejects(busy.open(),error);
  assert.equal(calls,3);
  busy.dispose();
});

test("V126 constraint failure relaxes dimensions while retaining front preference",async()=>{
  const mock=fixture();
  const seen:MediaStreamConstraints[]=[];
  const session=new CameraSession({...mock,getUserMedia:async constraints=>{
    seen.push(constraints);
    if(seen.length===1) throw new DOMException("frameRate","OverconstrainedError");
    return mock.stream;
  }});
  await session.open();
  assert.deepEqual(seen[1],{audio:false,video:{facingMode:{ideal:"user"}}});
  session.dispose();
});

test("V126 unmount during backoff never reopens the camera",async()=>{
  const mock=fixture();
  let calls=0;
  const session=new CameraSession({...mock,getUserMedia:async()=>{calls++;throw new DOMException("busy","NotReadableError");}});
  const opened=session.open();
  await new Promise(resolve=>setTimeout(resolve,20));
  session.dispose();
  await assert.rejects(opened,{name:"AbortError"});
  await new Promise(resolve=>setTimeout(resolve,650));
  assert.equal(calls,1);
});

const {cameraFailure,releaseCamera} = await import("../lib/camera-access.ts");
for (const [name,phase,text] of [
 ["NotAllowedError","denied","Quyền camera"], ["PermissionDeniedError","denied","Quyền camera"],
 ["NotReadableError","camera_busy","ứng dụng/tab khác"], ["TrackStartError","camera_busy","ứng dụng/tab khác"],
 ["NotFoundError","no_camera","Không tìm thấy"], ["DevicesNotFoundError","no_camera","Không tìm thấy"],
 ["OverconstrainedError","error","cấu hình"], ["ConstraintNotSatisfiedError","error","cấu hình"],
 ["AbortError","error","gián đoạn"], ["SecurityError","error","chính sách bảo mật"],
 ["InvalidStateError","error","trạng thái hoạt động"], ["TypeError","unsupported","HTTPS"],
]) test(`V126 maps ${name} with an accurate recovery step`,()=>{
 const failure=cameraFailure(new DOMException("fixture",name));
 assert.equal(failure?.phase,phase); assert.ok(failure?.message.includes(text));
 assert.match(failure.message,/Hãy|hãy/);
});
test("V126 unknown errors keep the caller's fallback",()=>assert.equal(cameraFailure(new Error("unknown")),undefined));
test("V126 permission denial never retries",async()=>{
 let calls=0;
 const session=new CameraSession({...fixture(),getUserMedia:async()=>{calls++;throw new DOMException("denied","NotAllowedError");}});
 await assert.rejects(session.open(),{name:"NotAllowedError"});
 assert.equal(calls,1);session.dispose();
});
test("V126 shared release stops audio and video and detaches preview",()=>{
 const mock=fixture();let stopped=0;
 releaseCamera({getTracks:()=>[{stop(){stopped++;}},{stop(){stopped++;}}]} as unknown as MediaStream,mock.video);
 assert.equal(stopped,2);assert.equal(mock.video.srcObject,null);
});

const {acquireCamera} = await import("../lib/camera-access.ts");
test("V131 selected-device constraints let the consumer recover to front", async () => {
 const seen: MediaStreamConstraints[] = [];
 await assert.rejects(acquireCamera(async constraints => {
  seen.push(constraints); throw new DOMException("missing device", "OverconstrainedError");
 }, {audio:false,video:{deviceId:{exact:"missing"}}}), {name:"OverconstrainedError"});
 assert.equal(seen.length, 1);
});
test("V131 relaxes dimensions while preserving front preference, then permits any camera", async () => {
 const mock = fixture(), seen: MediaStreamConstraints[] = [];
 const stream = await acquireCamera(async constraints => {
  seen.push(constraints);
  if (seen.length < 3) throw new DOMException("constraints", "OverconstrainedError");
  return mock.stream;
 }, {audio:false,video:{width:{ideal:640},facingMode:{ideal:"user"}}});
 assert.deepEqual(seen.slice(1), [{audio:false,video:{facingMode:{ideal:"user"}}},{audio:false,video:true}]);
 assert.equal(stream, mock.stream);
 releaseCamera(stream);
});

test("V131 constraint fallback stops after exhausting front and any camera", async () => {
 let calls = 0;
 await assert.rejects(acquireCamera(async () => {
  calls++; throw new DOMException("unsupported", "OverconstrainedError");
 }, {audio:false,video:{facingMode:{ideal:"user"}}}), {name:"OverconstrainedError"});
 assert.equal(calls, 3);
});
