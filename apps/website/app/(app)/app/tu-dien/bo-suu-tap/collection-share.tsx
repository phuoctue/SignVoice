"use client";

import { Copy, Link2, Share2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { Button } from "../../../../../components/ui-app/button";
import { record } from "../../../../../lib/auth-session";
import { notify } from "../../../../../lib/notify";
import { ModalDialog } from "../library-controls";
import { type decodeCollectionMetadata, decodeCollectionSharing, publicCollectionHref } from "./collection-data";

type Collection = NonNullable<ReturnType<typeof decodeCollectionMetadata>>;

export function CollectionShare({ collection, close }: { collection: Collection; close: () => void }) {
  const { request } = useAppAccount();
  const [settings, setSettings] = useState(collection);
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const action = useRef<AbortController>(null);
  const blocked = settings.moderation === "BLOCKED";
  const restricted = blocked || settings.moderation === "HIDDEN";
  const canShare = collection.libraryCount > 0 && !blocked;
  const code = settings.shareCode;
  useEffect(() => () => action.current?.abort(), []);

  async function update(target: "share" | "discovery", enabled: boolean) {
    if (action.current) return;
    const controller = new AbortController();
    action.current = controller;
    setPending(true);
    setError("");
    try {
      const next = await request(`/api/v1/sign-collections/${collection.id}/${target}`, decodeCollectionSharing, {
        method: "POST", body: { enabled }, signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        setSettings((previous) => ({ ...previous, ...next }));
        setConfirm(false);
      }
    } catch (failure) {
      const code = record(failure)?.code;
      if (!controller.signal.aborted) setError(code === "COLLECTION_MODERATION_BLOCKED"
        ? "Bộ đang được kiểm duyệt. Hãy chỉnh sửa và gửi lại để kiểm tra."
        : code === "COLLECTION_EMPTY" ? "Thêm ít nhất một ký hiệu công khai trước khi đăng bộ."
        : "Chưa cập nhật được chia sẻ. Hãy thử lại.");
    } finally {
      if (!controller.signal.aborted) { action.current = null; setPending(false); }
    }
  }

  function shareUrl() {
    return `${window.location.origin}${publicCollectionHref(code ?? "")}`;
  }

  async function copy(link: boolean) {
    try {
      await navigator.clipboard.writeText(link ? shareUrl() : code ?? "");
      notify.success(link ? "Đã sao chép liên kết." : "Đã sao chép mã.");
    } catch {
      setError("Chưa sao chép được. Bạn có thể chọn và sao chép mã bên dưới.");
    }
  }

  async function share() {
    try {
      await navigator.share({ title: "Chia sẻ bộ sưu tập SignVoice", text: `Cùng học bộ “${collection.name}” trên SignVoice.`, url: shareUrl() });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setError("Chưa mở được trình chia sẻ. Hãy dùng Sao chép liên kết.");
    }
  }

  const title = confirm ? "Đăng bộ lên khám phá?" : "Chia sẻ bộ sưu tập";
  return <ModalDialog key={title} open ariaLabel={title} canClose={!pending} dismissOnBackdrop={false}
    panelClassName="learn-goal-form collection-editor collection-share" onClose={confirm ? () => setConfirm(false) : close}>
    <h2>{title}</h2>
    {confirm ? <>
      <p>Mọi người sẽ tìm được tên, ảnh đại diện, mô tả và các từ thư viện trong bộ. Từ riêng, ghi chú và tiến độ không được chia sẻ. Bạn có thể gỡ bộ bất cứ lúc nào.</p>
      {error && <p className="hub-error" role="alert">{error}</p>}
      <div className="learn-dialog-actions">
        <Button variant="ghost" disabled={pending} onClick={() => { setConfirm(false); setError(""); }}>Để riêng tư</Button>
        <Button disabled={pending} onClick={() => void update("discovery", true)}>{pending ? "Đang đăng…" : "Đăng công khai"}</Button>
      </div>
    </> : <>
      <p>Chia sẻ ảnh đại diện và các từ thư viện trong bộ. Từ riêng, ghi chú và tiến độ của bạn không được chia sẻ.</p>
      {blocked && <p className="hub-error">Bộ đang bị chặn. Liên kết không thể mở cho người khác. Hãy chỉnh sửa và gửi lại để kiểm tra.</p>}
      {collection.libraryCount === 0 && <p>Thêm ít nhất một từ thư viện để người khác có nội dung xem.</p>}
      <div className="collection-panel-actions">
        {code ? <>
          {typeof navigator !== "undefined" && typeof navigator.share === "function" && <Button disabled={pending || !canShare} onClick={() => void share()}>
            <Share2 aria-hidden="true" />Chia sẻ qua ứng dụng
          </Button>}
          <Button variant="outline" disabled={pending || blocked} onClick={() => void copy(true)}><Link2 aria-hidden="true" />Sao chép liên kết</Button>
          {!blocked && <details><summary>Mã chia sẻ</summary><code>{code}</code></details>}
          <Button variant="outline" disabled={pending || blocked} onClick={() => void copy(false)}><Copy aria-hidden="true" />Sao chép mã</Button>
          <Button variant="outline" className="collection-danger" disabled={pending} onClick={() => void update("share", false)}>Tắt mã chia sẻ</Button>
        </> : <Button disabled={pending || !canShare} onClick={() => void update("share", true)}><Share2 aria-hidden="true" />Bật chia sẻ</Button>}
      </div>
      <div className="collection-share-setting">
        <label htmlFor="collection-discoverable">Hiện trong khám phá công khai</label>
        <input id="collection-discoverable" type="checkbox" role="switch" checked={settings.discovery} aria-checked={settings.discovery}
          aria-describedby="collection-discoverable-hint" disabled={pending || ((!canShare || restricted) && !settings.discovery)}
          onChange={(event) => {
            if (event.currentTarget.checked) { setError(""); setConfirm(true); }
            else void update("discovery", false);
          }} />
        <p id="collection-discoverable-hint">Để mọi người tìm bộ trong SignVoice. Tắt mục này vẫn giữ liên kết riêng.</p>
      </div>
      {pending && <p role="status">Đang cập nhật…</p>}
      {error && <p className="hub-error" role="alert">{error}</p>}
      <div className="learn-dialog-actions"><Button variant="ghost" onClick={close} disabled={pending}>Đóng</Button></div>
    </>}
  </ModalDialog>;
}
