"use client";

import { Camera, Mic } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "../../../../../components/ui-app/button";
import { signToSpeechPath } from "../../../../../lib/app-routes";

type Kind = "camera" | "microphone";
type State = "granted" | "denied" | "prompt" | "unsupported";
const stateLabel: Record<State, string> = { granted: "Đã cấp", denied: "Bị từ chối", prompt: "Chưa hỏi", unsupported: "Không hỗ trợ" };
// Same key the camera screen reads; only that document may use the camera (Permissions-Policy).
const cameraStartKey = "signvoice-camera-start";

async function query(kind: Kind): Promise<State> {
  try {
    const status = await navigator.permissions.query({ name: kind as PermissionName });
    return status.state;
  } catch {
    return "unsupported";
  }
}

function browserSteps() {
  const ua = navigator.userAgent;
  if (/Firefox\//.test(ua)) return "Firefox: bấm biểu tượng quyền bên trái thanh địa chỉ, xóa mục bị chặn của Camera/Micro rồi tải lại trang.";
  if (/Edg\//.test(ua)) return "Edge: bấm biểu tượng ổ khóa bên trái thanh địa chỉ → Quyền cho trang web này → chọn Cho phép cho Camera/Micro, rồi tải lại trang.";
  if (/Chrome\//.test(ua)) return "Chrome: bấm biểu tượng ổ khóa bên trái thanh địa chỉ → Cài đặt trang web → chọn Cho phép cho Camera/Micrô, rồi tải lại trang.";
  if (/Safari\//.test(ua)) return "Safari: menu Safari → Cài đặt → Trang web → Camera/Micrô, chọn Cho phép cho signvoice, rồi tải lại trang.";
  return "Mở cài đặt quyền của trình duyệt cho trang này, chọn Cho phép Camera/Micro rồi tải lại trang.";
}

export function DevicePermissions() {
  const [state, setState] = useState<Record<Kind, State>>({ camera: "unsupported", microphone: "unsupported" });
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState(false);
  const [devices, setDevices] = useState("");

  const refresh = useCallback(async () => {
    const [camera, microphone] = await Promise.all([query("camera"), query("microphone")]);
    setState({ camera, microphone });
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  async function grantMic() {
    setBusy(true);
    setResult("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      for (const track of stream.getTracks()) track.stop();
      setResult("Đã cấp quyền micro.");
    } catch (failure) {
      const name = failure instanceof DOMException ? failure.name : "";
      setResult(name === "NotFoundError" ? "Không tìm thấy micro trên thiết bị." : "Chưa cấp được quyền micro.");
    } finally {
      setBusy(false);
      void refresh();
    }
  }

  function openCamera() {
    try { window.sessionStorage.setItem(cameraStartKey, String(Date.now())); } catch { /* The button there starts the camera. */ }
    window.location.assign(signToSpeechPath);
  }

  async function checkDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) { setDevices("Trình duyệt này không cho kiểm tra thiết bị."); return; }
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const cameras = list.filter((item) => item.kind === "videoinput").length;
      const mics = list.filter((item) => item.kind === "audioinput").length;
      setDevices(`Tìm thấy ${cameras} camera và ${mics} micro.`);
    } catch {
      setDevices("Chưa kiểm tra được thiết bị.");
    }
  }

  const row = (kind: Kind, label: string, Icon: typeof Camera) => <div className="account-perm" key={kind}>
    <div className="account-perm-head">
      <strong><Icon size={20} strokeWidth={1.85} aria-hidden="true" />{label}</strong>
      <span className="account-perm-state" data-state={state[kind]}>{stateLabel[state[kind]]}</span>
    </div>
    <div className="account-perm-actions">
      {kind === "microphone"
        ? state.microphone !== "denied" && state.microphone !== "granted" && <Button type="button" variant="outline" disabled={busy} onClick={() => void grantMic()}>Cấp quyền micro</Button>
        : state.camera !== "granted" && state.camera !== "denied" && <Button type="button" variant="outline" onClick={openCamera}>Mở màn camera để cấp quyền</Button>}
      <Button type="button" variant="ghost" onClick={() => void refresh()}>Kiểm tra lại</Button>
    </div>
    {state[kind] === "denied" && <div role="note">
      <small>Quyền đang bị chặn nên trình duyệt sẽ không hỏi lại. Cách mở lại:</small>
      <ul><li>{browserSteps()}</li></ul>
    </div>}
  </div>;

  return <section className="account-perms" aria-label="Quyền thiết bị">
    {row("camera", "Camera", Camera)}
    {row("microphone", "Microphone", Mic)}
    <div className="account-perm-actions">
      <Button type="button" variant="outline" onClick={() => void checkDevices()}>Thử thiết bị</Button>
    </div>
    <div role="status" aria-live="polite">{result && <p>{result}</p>}{devices && <p>{devices}</p>}</div>
  </section>;
}
