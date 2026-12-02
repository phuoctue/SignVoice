"use client";

import { LockKeyhole } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "../lib/app-session";
import { dictionaryBrowseRoute, guestConvertPath, signToSpeechPath } from "../lib/app-routes";
import { requestAuth } from "../lib/auth-api";
import { markNewAccount } from "../lib/first-run";
import { type AuthNotice, authMessage, authUrl, type FieldErrors, safeReturn } from "../lib/auth-rules";
import { allowGuestLogin, finishGuestOperation, guestReplacement, observeGuestGrant, record } from "../lib/auth-session";
import { readCommunicateDraft } from "../lib/communicate-draft";
import {
  conversionDeadline, decodeGuestTrial, elapsedMs, guestAccess, guestClock, guestConsent, guestDate, guestDeniedEvent, guestLoginNotice,
  type GuestTrial,
} from "../lib/guest";
import { notify } from "../lib/notify";
import { AppLink } from "./app-link";
import { AccountContext, useAppAccount } from "./app-session-guard";
import { AppShell } from "./app-shell";
import { Button } from "./ui-app/button";
import "./guest-area.css";

const privacySummary = "Dữ liệu khách được giữ 7 ngày. Sau đó bạn không xem hay chuyển được nữa, nhưng vẫn có thể tự xóa. Bản sao lưu dùng để khôi phục sự cố có thể còn dữ liệu tới khoảng 3 tháng.";
const privacyNotice = "Dữ liệu khách được giữ trong 7 ngày từ khi cấp lượt thử. Sau hạn này bạn không thể xem hay chuyển dữ liệu, nhưng vẫn có thể yêu cầu xóa dữ liệu còn lại nếu phiên khách còn hợp lệ. Việc dọn khỏi hệ thống đang dùng có mục tiêu trong 24 giờ tiếp theo; sự cố hoặc thời gian dừng có thể làm chậm. Khi xác nhận bỏ dữ liệu, máy chủ xóa trong giao dịch xử lý yêu cầu và chỉ báo thành công sau khi hoàn tất. Bản sao lưu chỉ phục vụ khôi phục sự cố, không dùng lại dữ liệu khách cho sản phẩm, được hạn chế truy cập và có thể còn dữ liệu đến hết thời hạn lưu bản sao. Khi lịch chạy đầy đủ, bản sao cũ nhất có thể khoảng 92 ngày từ ngày sao lưu (khoảng 99 ngày hoặc hơn từ lúc cấp lượt); hiện chưa có giới hạn tối đa hữu hạn khi bỏ lỡ lịch hoặc dọn bản sao bị gián đoạn. Thông tin phiên giới hạn như thiết bị/IP có thể còn tối đa 90 ngày làm hồ sơ bảo mật.";
const noticeKey = "flutter.guest_notice_dismissed_until";
const reloadAge = 30_000;

type Confirmation = "discard" | "replace" | "logout";
type Account = { email: string; password: string; displayName: string };
type Guest = {
  trial?: GuestTrial;
  loading: boolean;
  failed: boolean;
  seconds: number;
  ended: boolean;
  busy: boolean;
  unknown: boolean;
  message: string;
  deadline: string | null;
  allows: (action: string) => boolean;
  reload: () => Promise<boolean>;
  ask: (kind: Confirmation) => void;
  login: () => void;
  convert: (account: Account) => Promise<{ message: string; errors?: FieldErrors } | undefined>;
  registerFresh: (account: Account) => Promise<void>;
};
const GuestContext = createContext<Guest | null>(null);

export function useGuest() {
  const guest = useContext(GuestContext);
  if (!guest) throw new Error("Guest area requires a guest session");
  return guest;
}

/** Wraps every signed-in screen of a guest. Children mount only after GuestGate admits the current path. */
export function GuestArea({ children }: { children: ReactNode }) {
  const account = useAppAccount();
  const { id, request, sessionCutoffAt, end, switchUser, expireWith } = account;
  const router = useRouter();
  const [trial, setTrial] = useState<GuestTrial>();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [busy, setBusy] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const [message, setMessage] = useState("");
  const [confirming, setConfirming] = useState<{ kind: Confirmation; version: number | null }>();
  const since = useRef({ monotonic: 0, wall: 0 });
  const pending = useRef<Promise<boolean>>(null);
  const operating = useRef(false);
  const lastLoaded = useRef(0);

  const readElapsed = useCallback(() => elapsedMs(since.current, performance.now(), Date.now()), []);

  const load = useCallback((): Promise<boolean> => {
    // A status read that meets the old session mid-operation would discard the operation's own answer.
    if (operating.current) return Promise.resolve(false);
    pending.current ??= (async () => {
      setLoading(true);
      setFailed(false);
      const requestedAt = { monotonic: performance.now(), wall: Date.now() };
      lastLoaded.current = requestedAt.wall;
      try {
        const next = await request("/api/v1/guest-trial/status", decodeGuestTrial);
        // Include time spent waiting for the status response in the countdown.
        since.current = requestedAt;
        setElapsed(readElapsed());
        setTrial(next);
        try {
          observeGuestGrant(window.localStorage, next.nextTrialAvailableAt);
        } catch { /* The server still rejects a stale grant. */ }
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
  }, [request, readElapsed]);

  useEffect(() => {
    void load();
    const visible = () => {
      if (document.hidden) return;
      setElapsed(readElapsed());
      if (Date.now() - lastLoaded.current >= reloadAge) void load();
    };
    const denied = () => { void load(); };
    document.addEventListener("visibilitychange", visible);
    window.addEventListener(guestDeniedEvent, denied);
    return () => {
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener(guestDeniedEvent, denied);
    };
  }, [load, readElapsed]);

  const remaining = Math.max(0, (trial?.remainingMs ?? 0) - elapsed);
  const ended = trial !== undefined && remaining <= 0;
  const running = trial !== undefined && !ended;

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setElapsed(readElapsed()), 1000);
    return () => window.clearInterval(timer);
  }, [running, readElapsed]);

  // The local clock only locks the screen; the server then reports what is still allowed.
  const timedOut = ended && trial.dataState === "trial_active";
  useEffect(() => { if (timedOut) void load(); }, [timedOut, load]);

  const deadline = conversionDeadline(trial, sessionCutoffAt);
  const verified = trial !== undefined && !loading && !failed && !busy && !unknown;
  const convertible = trial !== undefined && (!deadline || Date.parse(deadline) > trial.serverNow + elapsed);

  function allows(action: string) {
    return verified && trial.actions.includes(action) && (action !== "convert" || convertible);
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

  /** A refreshed cookie may belong to another account, so confirm the owner right before a destructive request. */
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
    try {
      return await work();
    } finally {
      operating.current = false;
      setBusy(false);
    }
  }

  /** An unanswered request may have committed: block further operations until the server confirms the session. */
  function unsure(text: string) {
    setUnknown(true);
    setMessage(text);
  }

  async function settle(text: string) {
    expireWith("guest-expired");
    setMessage(text);
    operating.current = false;
    await load();
  }

  function discard(version: number) {
    return run("guest-discard-unknown", async () => {
      try {
        await confirmOwner();
        await request("/api/v1/guest-data/discard", (value) => record(value)?.discarded === true ? true : undefined, {
          method: "POST", body: { expectedDataVersion: version, confirmDiscard: true },
        });
      } catch (error) {
        if (error instanceof ApiError && [400, 409, 429].includes(error.status)) {
          await settle("Chưa xóa dữ liệu. Hãy kiểm tra lại trạng thái rồi xác nhận lại.");
        } else unsure("Chưa xác nhận được việc xóa dữ liệu. Mất phiên không chứng minh dữ liệu đã được xóa. Hãy kiểm tra kết nối và thử kiểm tra trạng thái; không thể xác nhận nếu phiên đã hết hạn.");
        return;
      }
      end(authUrl("login", undefined, "guest-discarded"));
    });
  }

  function replace(version: number) {
    return run("guest-replace-unknown", async () => {
      const store = window.localStorage;
      let operation: ReturnType<typeof guestReplacement>;
      try {
        operation = guestReplacement(store, id ?? "", version);
      } catch {
        await settle("Hãy xác minh lại phiên khách trước khi thử lại yêu cầu đang chờ.");
        return;
      }
      let user: unknown;
      try {
        await confirmOwner();
        user = await request("/api/v1/auth/guest", (value) => {
          const next = record(record(value)?.user);
          return next?.isGuest === true ? next : undefined;
        }, { method: "POST", body: operation });
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) {
          finishGuestOperation(store, operation.requestKey, error.data?.nextTrialAvailableAt);
        }
        if (error instanceof ApiError && ([400, 409, 429].includes(error.status) || error.code === "GUEST_GRANTS_PAUSED")) {
          const next = error.data?.nextTrialAvailableAt;
          await settle(typeof next === "string"
            ? `Chưa cấp lượt thử cho yêu cầu này. Thử lại lúc ${guestDate(next)}. Cần xác nhận một yêu cầu mới.`
            : error.code === "GUEST_DATA_CHANGED" ? "Dữ liệu khách đã thay đổi. Hãy kiểm tra lại trạng thái rồi xác nhận lại."
              : authMessage("guest", error.status, typeof error.code === "string" ? error.code : ""));
        } else unsure("Chưa xác nhận được lượt mới. Kiểm tra trạng thái trước khi tiếp tục; không thể kết luận dữ liệu cũ đã bị xóa.");
        return;
      }
      finishGuestOperation(store, operation.requestKey);
      switchUser(user);
    });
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

  function ask(kind: Confirmation) {
    setConfirming({ kind, version: trial?.dataVersion ?? null });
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

  async function confirmed() {
    const current = confirming;
    setConfirming(undefined);
    if (current?.kind === "logout") {
      await account.logout();
      return;
    }
    const version = current?.version;
    // The consent names one version of the data; anything newer needs a new consent.
    if (!current || version === null || version === undefined || version !== trial?.dataVersion ||
        !allows(current.kind === "discard" ? "discard" : "new_trial")) return;
    if (current.kind === "discard") await discard(version);
    else await replace(version);
  }

  const leave = useCallback(async () => setConfirming({ kind: "logout", version: null }), []);
  const guestAccount = useMemo(() => ({ ...account, logout: leave }), [account, leave]);
  const guest: Guest = {
    trial, loading, failed, seconds: Math.ceil(remaining / 1000), ended, busy, unknown, message, deadline,
    allows, reload, ask, login, convert, registerFresh,
  };

  return <AccountContext.Provider value={guestAccount}>
    <GuestContext.Provider value={guest}>
      <AppShell onLogout={leave} banner={<GuestBanner />}><GuestGate>{children}</GuestGate></AppShell>
      {confirming && <GuestDialog kind={confirming.kind} close={() => setConfirming(undefined)} confirm={() => void confirmed()}
        register={() => {
          setConfirming(undefined);
          if (window.location.pathname === signToSpeechPath) window.location.assign(guestConvertPath);
          else router.push(guestConvertPath);
        }} />}
    </GuestContext.Provider>
  </AccountContext.Provider>;
}

function useGuestPath() {
  return guestAccess(usePathname(), useSearchParams().get("study") === "1");
}

function GuestBanner() {
  const { trial, ended, seconds } = useGuest();
  const { sessionCutoffAt } = useAppAccount();
  const path = usePathname();
  const access = useGuestPath();
  if (access !== "trial" || !trial || ended) return null;
  // A dated legacy session keeps its deadline in view.
  return <details className="guest-banner" data-testid="guest-banner" open={sessionCutoffAt !== null || undefined} key={path}>
    <summary><span className="sr-only">Dữ liệu khách. Mở để xem thời gian còn lại và hạn giữ dữ liệu. </span>
      <span role="timer" aria-live="off">Dùng thử · còn {guestClock(seconds)}</span></summary>
    <GuestPanel compact />
  </details>;
}

function GuestGate({ children }: { children: ReactNode }) {
  const guest = useGuest();
  const { id } = useAppAccount();
  const access = useGuestPath();
  if (access === "public" || (access === "trial" && guest.trial && !guest.ended)) return children;
  const permanent = access === "account";
  const draft = guest.ended && !permanent ? readCommunicateDraft(id).trim() : "";
  const title = permanent ? "Cần tài khoản cá nhân"
    : guest.failed ? "Chưa kiểm tra được phiên dùng thử"
      : guest.ended ? "Đã hết thời gian dùng thử" : "Đang kiểm tra phiên dùng thử";
  async function copy() {
    try {
      await navigator.clipboard.writeText(draft);
      notify.success("Đã sao chép văn bản.");
    } catch {
      notify.error("Không sao chép được văn bản.");
    }
  }
  return <div className="guest-lock" data-testid="guest-lock" data-access={access}>
    <span className="guest-lock-icon"><LockKeyhole size={26} aria-hidden="true" /></span>
    <h1>{title}</h1>
    {permanent && <p className="guest-lock-intro">Đăng nhập hoặc tạo tài khoản để dùng tính năng này và lưu dữ liệu của bạn.</p>}
    {!permanent && guest.ended && !guest.failed && <h2>Tiếp tục cùng SignVoice</h2>}
    <GuestPanel />
    {draft && <div className="guest-draft" data-testid="guest-draft">
      <h2>Bản nháp của bạn</h2>
      <p>{draft}</p>
      <Button variant="ghost" onClick={() => void copy()}>Sao chép bản nháp</Button>
    </div>}
    <Button asChild variant="ghost"><AppLink href={dictionaryBrowseRoute.next}>Xem từ điển công khai</AppLink></Button>
  </div>;
}

function dismissed() {
  try {
    return Number(window.localStorage.getItem(noticeKey)) > Date.now();
  } catch {
    return false;
  }
}

export function GuestPanel({ compact = false, dismissible = false }: { compact?: boolean; dismissible?: boolean }) {
  const guest = useGuest();
  const { sessionCutoffAt, logout } = useAppAccount();
  const [hidden, setHidden] = useState(dismissed);
  const { trial, ended, loading, failed, busy, unknown, message } = guest;
  const running = trial !== undefined && !ended;
  const canHide = dismissible && running && !sessionCutoffAt;
  if (canHide && hidden) return null;

  function hide() {
    try {
      window.localStorage.setItem(noticeKey, String(Date.now() + 86_400_000));
    } catch { /* The notice returns on the next visit. */ }
    setHidden(true);
  }

  const action = (testId: string, label: string, onClick: () => void, variant: "default" | "outline" | "ghost" = "outline") =>
    <Button type="button" variant={variant} data-testid={testId} disabled={busy} onClick={onClick}>{label}</Button>;
  const link = (testId: string, label: string) =>
    <Button asChild><AppLink data-testid={testId} href={guestConvertPath}>{label}</AppLink></Button>;

  return <section className="guest-panel" data-testid="guest-panel" aria-label="Dữ liệu khách và thời hạn">
    <h2>{failed && !trial ? "Trạng thái phiên dùng thử"
      : !trial ? "Đang kiểm tra tài khoản khách"
      : trial.dataState === "legacy_unknown" && !trial.dataRetainedUntil ? "Chưa xác định thời hạn dữ liệu khách"
        : trial.dataState === "expired" ? "Đã hết quyền truy cập dữ liệu khách"
          : ended ? "Lượt thử đã kết thúc" : "Bạn đang dùng tài khoản khách"}</h2>
    {trial && <div className="guest-facts">
      {running && <p role="timer" aria-live="off" data-testid="guest-remaining">Dùng thử · còn {guestClock(guest.seconds)}</p>}
      {failed && <p>Thông tin xác nhận gần nhất; chưa kiểm tra lại được với máy chủ.</p>}
      <p>Hạn giữ dữ liệu: {guestDate(trial.dataRetainedUntil)}</p>
      <p>Lượt thử tiếp theo: {guestDate(trial.nextTrialAvailableAt)}</p>
      {sessionCutoffAt && <p>Phiên khách hết hạn: {guestDate(sessionCutoffAt)}. Hạn chuyển tài khoản: {guestDate(guest.deadline)}.</p>}
    </div>}
    {(loading || busy) && <div className="lib-progress" role="progressbar" aria-label="Đang kiểm tra với máy chủ" />}
    {failed && <p role="alert">Không thể kiểm tra trạng thái. Vui lòng kiểm tra kết nối.</p>}
    {failed && !unknown && action("guest-retry", "Thử lại", () => void guest.reload(), "default")}
    <p role="status" hidden={!message}>{message}</p>
    {unknown && action("guest-reconcile", "Kiểm tra trạng thái", () => void guest.reload(), "default")}
    {!compact && !loading && !unknown && !failed && action("guest-refresh", "Cập nhật trạng thái", () => void guest.reload())}
    {guest.allows("convert") && link("guest-convert", "Đăng ký tài khoản mới để giữ dữ liệu")}
    {!compact && <>
      {!failed && !unknown && trial?.dataState === "expired" && link("guest-register-fresh", "Tạo tài khoản mới không giữ dữ liệu khách")}
      {guest.allows("discard") && action("guest-discard", "Bỏ dữ liệu khách", () => guest.ask("discard"))}
      {guest.allows("new_trial") && action("guest-replace", "Bắt đầu lượt thử mới 10 phút", () => guest.ask("replace"))}
      {action("guest-login", "Đăng nhập tài khoản có sẵn", guest.login)}
      <details className="guest-policy"><summary>Chi tiết lưu dữ liệu</summary>
        <p>{privacySummary}</p><p>{guestLoginNotice}</p><p>{privacyNotice}</p>
      </details>
      {action("guest-logout", "Thoát chế độ khách", () => void logout(), "ghost")}
    </>}
    {canHide && <Button type="button" variant="ghost" data-testid="guest-hide" onClick={hide}>Ẩn nhắc nhở</Button>}
  </section>;
}

function GuestDialog({ kind, close, confirm, register }: { kind: Confirmation; close: () => void; confirm: () => void; register: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { trial, deadline, allows } = useGuest();
  const { sessionCutoffAt } = useAppAccount();
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  const undated = !deadline || (trial?.dataState === "legacy_unknown" && !trial.dataRetainedUntil);
  const texts = kind === "logout" ? {
    title: "Thoát chế độ khách?",
    body: `Bạn không thể quay lại dữ liệu khách này sau khi thoát. ${!trial ? "Chưa tải được hạn giữ dữ liệu…"
      : undated ? `Máy chủ chưa xác định hạn giữ dữ liệu của phiên này; không thể hẹn ngày dọn dữ liệu.${sessionCutoffAt ? ` Phiên khách hết hạn: ${guestDate(sessionCutoffAt)}.` : ""}`
        : `Hạn giữ hoặc chuyển dữ liệu của phiên này là ${guestDate(deadline)}. Dữ liệu được dọn theo hạn giữ dữ liệu của máy chủ (mục tiêu trong 24 giờ sau hạn giữ, có thể chậm khi sự cố).`
    } Đăng ký tài khoản mới ngay khi còn quyền chuyển để giữ dữ liệu.`,
    cancel: "Ở lại", confirm: "Đăng xuất",
  } : {
    title: kind === "replace" ? "Bỏ dữ liệu và bắt đầu lượt mới?" : "Bỏ dữ liệu khách?",
    body: `Chỉ dữ liệu của khách hiện tại, lượt cấp ${guestDate(trial?.startedAt)}, sẽ bị xóa: hội thoại, lịch sử tìm kiếm, tiến độ học, từ cá nhân, bộ sưu tập/ghi chú, yêu thích và thông báo nếu có. Không thể hoàn tác. Dữ liệu tài khoản có sẵn không bị xóa. ${
      kind === "replace" ? `Lượt mới bắt đầu trống và kéo dài 10 phút. ${guestConsent}` : "Bỏ dữ liệu không cấp thêm lượt thử."}`,
    cancel: "Hủy", confirm: kind === "replace" ? "Bỏ dữ liệu và bắt đầu" : "Xác nhận bỏ dữ liệu khách",
  };

  return <dialog ref={dialog} className="app-ui-scope guest-dialog" data-testid="guest-dialog" aria-labelledby="guest-dialog-title"
    aria-describedby="guest-dialog-body" onCancel={(event) => { event.preventDefault(); close(); }}>
    <h2 id="guest-dialog-title">{texts.title}</h2>
    <p id="guest-dialog-body">{texts.body}</p>
    <div className="guest-dialog-actions">
      <Button type="button" variant="ghost" autoFocus onClick={close}>{texts.cancel}</Button>
      {kind === "logout" && allows("convert") && <Button type="button" variant="ghost" onClick={register}>Đăng ký để giữ dữ liệu</Button>}
      <Button type="button" variant="ghost" data-testid="guest-confirm" onClick={confirm}>{texts.confirm}</Button>
    </div>
  </dialog>;
}
