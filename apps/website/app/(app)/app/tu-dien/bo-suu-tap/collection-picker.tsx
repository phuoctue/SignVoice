"use client";

import { useRouter } from "../../../../../lib/i18n/app-navigation";
import { useEffect, useRef, useState } from "react";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { AppHeaderContent } from "../../../../../components/app-shell";
import { Button } from "../../../../../components/ui-app/button";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { collectionHref } from "../../../../../lib/app-routes";
import { record } from "../../../../../lib/auth-session";
import { notify } from "../../../../../lib/notify";
import { LearningError, LearningPager } from "../learn-controls";
import { useLearningPage } from "../use-learning-page";
import { decodeCollection } from "./collection-data";
import { CollectionSearch } from "./collection-detail";
import { CollectionPhoto } from "./collection-editor";

export function CollectionPicker({ id }: { id: string }) {
  const router = useRouter();
  const { request } = useAppAccount();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const action = useRef<AbortController>(null);
  const api = `/api/v1/sign-collections/${id}` as const;
  const { data, busy, failed, reload } = useLearningPage(`${api}/candidates?${new URLSearchParams({ page: String(page), search })}`, decodeCollection);
  useEffect(() => () => action.current?.abort(), []);

  async function save() {
    if (action.current || selected.size === 0) return;
    const controller = new AbortController();
    action.current = controller;
    setSaving(true);
    setError("");
    try {
      await request(`${api}/entries`, record, { method: "POST", body: { entryIds: [...selected] }, signal: controller.signal });
      if (!controller.signal.aborted) {
        notify.success("Đã thêm ký hiệu vào bộ sưu tập.");
        router.replace(collectionHref(id));
      }
    } catch (failure) {
      const code = record(failure)?.code;
      if (!controller.signal.aborted) setError(code === "COLLECTION_WORD_LIMIT"
        ? "Mỗi bộ tối đa 200 từ. Hãy bớt từ đang chọn."
        : code === "COLLECTION_ENTRY_UNAVAILABLE" ? "Một số từ không còn công khai. Hãy tải lại danh sách."
        : "Chưa thêm được ký hiệu. Lựa chọn của bạn vẫn được giữ.");
    } finally {
      if (!controller.signal.aborted) { action.current = null; setSaving(false); }
    }
  }

  return <div className="app-learning-hub collection-picker" aria-busy={busy || saving}>
    <AppHeaderContent title="Thêm ký hiệu" actions={
      <Button variant="ghost" className="collection-picker-clear" disabled={saving || !selected.size} onClick={() => setSelected(new Set())}>Bỏ chọn</Button>
    } />
    <p>Chọn từ thư viện. Ảnh và video được dùng chung, không cần tải lên lại.</p>
    <CollectionSearch label="Tìm ký hiệu" search={search} change={(value) => {
      if (value === search && page === 1) reload();
      setPage(1);
      setSearch(value);
    }} />
    {busy && <div className="lib-progress" role="progressbar" aria-label="Đang tải ký hiệu" />}
    {failed && <LearningError message="Chưa tải được ký hiệu. Hãy thử lại." retry={reload} />}
    {!busy && !failed && data?.items.length === 0 && <div className="lib-empty" role="status">
      <h3>Không tìm thấy ký hiệu</h3><p>Thử tên hoặc cách gọi khác.</p>
    </div>}
    {data && <div className="learn-word-grid">
      {data.items.map((item) => <article className="learn-word-card" key={item.id}>
        <label className="collection-picker-row">
          <CollectionPhoto thumbnail={item.posterPath ?? item.imagePaths[0]} />
          <span><strong>{item.word}</strong>{item.inCollection && <small>Đã có trong bộ</small>}</span>
          <input type="checkbox" aria-label={item.word} checked={item.inCollection || selected.has(item.id)}
            disabled={saving || item.inCollection || (!selected.has(item.id) && selected.size >= 200)}
            onChange={(event) => {
              const checked = event.currentTarget.checked;
              setSelected((previous) => {
                const next = new Set(previous);
                if (checked) next.add(item.id); else next.delete(item.id);
                return next;
              });
            }} />
        </label>
      </article>)}
    </div>}
    {data && <LearningPager page={data.page} pages={data.pages} busy={busy || saving} change={setPage} />}
    {error && <p className="hub-error" role="alert">{error}</p>}
    <div className="collection-picker-footer">
      <Button disabled={saving || !selected.size} onClick={() => void save()}>
        <MaterialIcon name="playlist_add" className="size-5" />{saving ? "Đang thêm…" : `Thêm ${selected.size} ký hiệu`}
      </Button>
    </div>
  </div>;
}
