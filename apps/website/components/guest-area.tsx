"use client";

import { LockKeyhole } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { ApiError } from "../lib/app-session";
import { dictionaryBrowseRoute, guestConvertPath } from "../lib/app-routes";
import { requestAuth } from "../lib/auth-api";
import { markNewAccount } from "../lib/first-run";
import { type AuthNotice, authMessage, authUrl, type FieldErrors, safeReturn } from "../lib/auth-rules";
import { allowGuestLogin, record } from "../lib/auth-session";
import { conversionDeadline, decodeGuestTrial, guestAccess, type GuestTrial } from "../lib/guest";
import { notify } from "../lib/notify";
import { AppLink } from "./app-link";
import { useAppAccount } from "./app-session-guard";
import { AppShell } from "./app-shell";
import { Button } from "./ui-app/button";
import "./guest-area.css";

type Account = { email: string; password: string; displayName: string };
type Guest = {
  trial?: GuestTrial;
  loading: boolean;
  failed: boolean;
  busy: boolean;
  unknown: boolean;
  message: string;
  allows: (action: string) => boolean;
  reload: () => Promise<boolean>;
  login: () => void;
  convert: (account: Account) => Promise<{ message: string; errors?: FieldErrors } | undefined>;
  registerFresh: (account: Account) => Promise<void>;
};
const GuestContext = createContext<Guest | null>(null);

export function useGuest() {
  const guest = useContext(GuestContext);
  if (!guest) throw new Error("Guest conversion requires a guest session");
  return guest;
}

/** Legacy guests may browse public content or register; protected children never mount. */
export function GuestArea({ children }: { children: ReactNode }) {
  const path = usePathname();
  const study = useSearchParams().get("study") === "1";
  const { logout } = useAppAccount();
  if (path === guestConvertPath) return <GuestConversionArea>{children}</GuestConversionArea>;
  return <AppShell onLogout={logout}>
    {guestAccess(path, study) === "public" ? children : <section className="guest-lock" data-testid="legacy-guest-notice" aria-labelledby="legacy-guest-heading">
      <span className="guest-lock-icon"><LockKeyhole size={26} aria-hidden="true" /></span>
      <h1 id="legacy-guest-heading">Chế độ khách đã ngừng hỗ trợ</h1>
      <p>Đăng ký tài khoản để tiếp tục học và sử dụng các công cụ giao tiếp. Bạn vẫn có thể xem từ điển công khai.</p>
      <p>Đăng ký để giữ dữ liệu khách khi máy chủ còn cho phép chuyển. Sau khi đăng xuất, bạn có thể không quay lại được dữ liệu của phiên này.</p>
      <Button asChild><AppLink href={guestConvertPath} data-testid="guest-register">Đăng ký tài khoản</AppLink></Button>
      <Button type="button" variant="outline" data-testid="guest-logout" onClick={() => void logout().catch(() => notify.error("Không thể đăng xuất. Vui lòng thử lại."))}>Đăng xuất</Button>
      <Button asChild variant="ghost"><AppLink href={dictionaryBrowseRoute.next}>Xem từ điển công khai</AppLink></Button>
    </section>}
  </AppShell>;
}

/** Reads legacy retention only while registering; no countdown or guest grant operations. */
function GuestConversionArea({ children }: { children: ReactNode }) {
  const account = useAppAccount();
  const { id, request, end, expireWith, sessionCutoffAt } = account;
  const [trial, setTrial] = useState<GuestTrial>();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const [message, setMessage] = useState("");
  const operating = useRef(false);
  const pending = useRef<Promise<boolean> | null>(null);

  const load = useCallback(() => {
    if (operating.current) return Promise.resolve(false);
    pending.current ??= (async () => {
      setLoading(true);
      setFailed(false);
      try {
        const next = await request("/api/v1/guest-trial/status", decodeGuestTrial);
        setTrial(next);
        return true;
      } catch {
        setFailed(true);
        return false;
      } finally {
        pending.current = null;
        setLoading(false);
      }
    })();
    return pending.current;
  }, [request]);

  useEffect(() => { void load(); }, [load]);
  const deadline = conversionDeadline(trial, sessionCutoffAt);
  const verified = trial !== undefined && !loading && !failed && !busy && !unknown;
  function allows(action: string) {
    return verified && trial.actions.includes(action) &&
      (action !== "convert" || !deadline || Date.parse(deadline) > trial.serverNow);
  }
  async function reload() {
    const read = await load();
    if (read) {
      expireWith("guest-expired");
      setUnknown(false);
      setMessage("");
    }
    return read;
  }
  async function confirmOwner() {
    const current = await request("/api/v1/auth/me", record);
    if (current.isGuest !== true || current.id !== id) {
      end("/");
      throw new Error("The guest session changed");
    }
  }
  async function run<T>(onExpired: AuthNotice, work: () => Promise<T>) {
    if (operating.current) return;
    await pending.current;
    if (operating.current) return;
    operating.current = true;
    setBusy(true);
    setMessage("");
    expireWith(onExpired);
    try { return await work(); }
    finally { operating.current = false; setBusy(false); }
  }
  function unsure(text: string) { setUnknown(true); setMessage(text); }
  async function settle(text: string) {
    expireWith("guest-expired");
    setMessage(text);
    operating.current = false;
    await load();
  }
  function convert(body: Account) {
    return run("guest-convert-unknown", async () => {
      try {
        await confirmOwner();
        await request("/api/v1/auth/convert-guest", (value) => record(value)?.loginRequired === true ? true : undefined, {
          method: "POST", body: { ...body, requireLogin: true },
        });
        try { markNewAccount(window.localStorage, { id: account.id }); } catch { /* Optional onboarding never blocks conversion. */ }
      } catch (error) {
        const code = error instanceof ApiError && typeof error.code === "string" ? error.code : "";
        if (error instanceof ApiError && ([400, 403, 409, 422, 429].includes(error.status))) {
          await settle("");
          return code === "AUTH_EMAIL_ALREADY_EXISTS"
            ? { message: "", errors: { email: "Email đã được dùng." } }
            : { message: error.status === 429 || code === "VALIDATION_ERROR" ? authMessage("register", error.status, code)
              : "Chưa chuyển được tài khoản. Hãy kiểm tra trạng thái khách rồi thử lại." };
        }
        unsure("Chưa xác nhận được kết quả chuyển tài khoản. Hãy kiểm tra lại trạng thái trước khi tiếp tục.");
        return { message: "" };
      }
      end(authUrl("login", undefined, "guest-converted"));
    });
  }

  /** Offered only once the server says this guest's data can no longer be kept. */
  async function registerFresh(body: Account) {
    await run("guest-expired", async () => {
      await requestAuth("register", { ...body, requireLogin: true });
      end(authUrl("login", undefined, "registered"));
    });
  }

  function login() {
    try {
      allowGuestLogin(window.localStorage, window.sessionStorage);
    } catch {
      notify.error("Trình duyệt không cho phép mở đăng nhập từ phiên khách.");
      return;
    }
    window.location.assign(authUrl("login", safeReturn(window.location.pathname + window.location.search)));
  }

  return <GuestContext.Provider value={{ trial, loading, failed, busy, unknown, message, allows, reload, login, convert, registerFresh }}>
    <AppShell onLogout={account.logout}>{children}</AppShell>
  </GuestContext.Provider>;
}
