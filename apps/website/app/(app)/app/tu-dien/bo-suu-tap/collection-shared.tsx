"use client";

import { ArrowLeft, BookmarkPlus, ChevronDown, Flag } from "lucide-react";
import { useRouter } from "../../../../../lib/i18n/app-navigation";
import { useEffect, useId, useRef, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { AppHeaderContent } from "../../../../../components/app-shell";
import { Button } from "../../../../../components/ui-app/button";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { collectionDiscoverPath, collectionHref } from "../../../../../lib/app-routes";
import { record } from "../../../../../lib/auth-session";
import { notify } from "../../../../../lib/notify";
import { LearningError, LearningPager } from "../learn-controls";
import { WordPreviewContent } from "../learn-preview";
import { ModalDialog } from "../library-controls";
import { useLearningPage } from "../use-learning-page";
import {
  decodeImportedCollection,
  decodeSharedCollection,
  reportCategoryLabels,
  validateReportForm,
} from "./collection-data";
import { CollectionPhoto } from "./collection-editor";
import "./collection-detail.css";

function ReportCollectionDialog({
  code,
  close,
}: {
  code: string;
  close: () => void;
}) {
  const { request } = useAppAccount();
  const [category, setCategory] = useState("");
  const [details, setDetails] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ category?: string; details?: string }>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const action = useRef<AbortController>(null);
  const selectId = useId();
  const detailsId = useId();

  useEffect(() => () => action.current?.abort(), []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || action.current) return;
    const validated = validateReportForm(category, details);
    if (Object.keys(validated.errors).length > 0 || !validated.body) {
      setFieldErrors(validated.errors);
      return;
    }
    const controller = new AbortController();
    action.current = controller;
    setBusy(true);
    setError("");
    setFieldErrors({});
    try {
      await request(`/api/v1/shared-collections/${code}/reports`, record, {
        method: "POST",
        body: validated.body,
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        notify.success("Đã ghi nhận báo cáo. Nhân viên sẽ kiểm tra nội dung.");
        close();
      }
    } catch (failure) {
      if (!controller.signal.aborted) {
        const errCode = record(failure)?.code;
        setError(
          errCode === "COLLECTION_REPORT_OWN"
            ? "Bạn có thể chỉnh sửa hoặc ngừng chia sẻ bộ của mình."
            : errCode === "AUTH_GUEST_RESTRICTED"
              ? "Đăng nhập tài khoản chính thức để gửi báo cáo."
              : "Chưa gửi được báo cáo. Hãy thử lại.",
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        action.current = null;
        setBusy(false);
      }
    }
  }

  return (
    <ModalDialog
      open
      onClose={close}
      canClose={!busy}
      dismissOnBackdrop={false}
      ariaLabel="Báo cáo bộ sưu tập"
      testId="shared-report-dialog"
      panelClassName="learn-goal-form collection-editor collection-report-dialog"
    >
      <h2>Báo cáo bộ sưu tập</h2>
      <p>
        Chọn vấn đề bạn gặp. Báo cáo được gửi để kiểm tra, không tự động chặn bộ. Danh tính của bạn không hiện cho nhân viên.
      </p>
      <form onSubmit={(event) => void submit(event)} noValidate>
        <label htmlFor={selectId}>
          Vấn đề cần báo cáo
          <select
            id={selectId}
            className="collection-select"
            value={category}
            disabled={busy}
            data-testid="shared-report-category"
            onChange={(event) => {
              setCategory(event.currentTarget.value);
              setFieldErrors((prev) => ({ ...prev, category: undefined }));
            }}
          >
            <option value="">Chọn vấn đề…</option>
            {Object.entries(reportCategoryLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {fieldErrors.category && (
          <p className="collection-field-error" role="alert" data-testid="shared-report-category-error">
            {fieldErrors.category}
          </p>
        )}

        <label htmlFor={detailsId} className="collection-outlined-field">
          <span className="collection-field-label">Mô tả thêm</span>
          <textarea
            id={detailsId}
            rows={4}
            maxLength={1000}
            value={details}
            readOnly={busy}
            data-testid="shared-report-details"
            onChange={(event) => {
              setDetails(event.currentTarget.value);
              setFieldErrors((prev) => ({ ...prev, details: undefined }));
            }}
          />
          <span className="collection-field-count" aria-hidden="true">
            {details.length}/1000
          </span>
        </label>
        {fieldErrors.details && (
          <p className="collection-field-error" role="alert" data-testid="shared-report-details-error">
            {fieldErrors.details}
          </p>
        )}
        {error && (
          <p className="hub-error" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" className="collection-dialog-submit" disabled={busy} data-testid="shared-report-submit">
          <Flag size={18} aria-hidden="true" />
          {busy ? "Đang gửi…" : "Gửi báo cáo"}
        </Button>
        <div className="learn-dialog-actions">
          <Button variant="ghost" className="collection-cancel" type="button" disabled={busy} onClick={close}>
            Hủy
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}

export function SharedCollectionPreview({ code }: { code: string }) {
  const router = useRouter();
  const { request } = useAppAccount();
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<string>();
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const action = useRef<AbortController>(null);

  const params = new URLSearchParams({ page: String(page) });
  const { data, busy, failed, reload } = useLearningPage(
    `/api/v1/shared-collections/${code}?${params}`,
    decodeSharedCollection,
  );

  useEffect(() => () => action.current?.abort(), []);
  useEffect(() => {
    if (data && page > data.pages) setPage(data.pages);
  }, [data, page]);

  async function saveCopy() {
    if (importing || action.current || !data || data.total === 0) return;
    const controller = new AbortController();
    action.current = controller;
    setImporting(true);
    setImportError("");
    try {
      const imported = await request(
        "/api/v1/sign-collections/import",
        decodeImportedCollection,
        {
          method: "POST",
          body: { code },
          signal: controller.signal,
        },
      );
      if (!controller.signal.aborted) {
        notify.success(
          imported.alreadySaved
            ? "Bộ sưu tập đã có trong thư viện của bạn."
            : "Đã lưu vào bộ sưu tập của tôi.",
        );
        router.replace(collectionHref(imported.id));
      }
    } catch (failure) {
      if (!controller.signal.aborted) {
        const errCode = record(failure)?.code;
        setImportError(
          errCode === "COLLECTION_SHARE_NOT_FOUND"
            ? "Mã chia sẻ không còn hiệu lực."
            : errCode === "COLLECTION_LIMIT"
              ? "Bạn đã có 100 bộ. Hãy xóa bớt trước khi lưu thêm."
              : errCode === "COLLECTION_EMPTY"
                ? "Bộ chưa có ký hiệu khả dụng để lưu. Hãy quay lại sau."
                : "Chưa lưu được bộ sưu tập. Hãy thử lại.",
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        action.current = null;
        setImporting(false);
      }
    }
  }

  return (
    <div className="app-learning-hub collection-detail collection-shared" data-testid="collection-shared" aria-busy={busy || importing}>
      <AppHeaderContent
        title="Bộ được chia sẻ"
        actions={
          data && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="collection-menu hub-refresh-mobile"
              aria-label="Báo cáo bộ sưu tập"
              title="Báo cáo bộ sưu tập"
              disabled={importing}
              data-testid="shared-report-open"
              onClick={() => setReportOpen(true)}
            >
              <Flag size={20} aria-hidden="true" />
            </Button>
          )
        }
      />

      <div className="collection-shared-bar">
        <AppLink href={collectionDiscoverPath} className="hub-text-button collection-shared-back">
          <ArrowLeft size={18} aria-hidden="true" />
          <span>Bộ sưu tập công khai</span>
        </AppLink>
        {data && (
          <Button
            type="button"
            variant="ghost"
            className="collection-shared-report-desktop"
            disabled={importing}
            data-testid="shared-report-open-desktop"
            onClick={() => setReportOpen(true)}
          >
            <Flag size={18} aria-hidden="true" />
            <span>Báo cáo bộ sưu tập</span>
          </Button>
        )}
      </div>

      {busy && <div className="lib-progress" role="progressbar" aria-label="Đang tải bộ được chia sẻ" />}
      {failed && (
        <LearningError
          message="Mã chia sẻ không còn hiệu lực hoặc chưa tải được dữ liệu. Hãy thử lại."
          retry={reload}
        />
      )}

      {data && (
        <>
          <header className="collection-shared-header">
            {data.collection.avatar && (
              <div className="collection-shared-avatar">
                <CollectionPhoto avatar={data.collection.avatar} label={`Ảnh đại diện bộ ${data.collection.name}`} />
              </div>
            )}
            <h2>{data.collection.name}</h2>
            {data.collection.description && <p className="collection-shared-desc">{data.collection.description}</p>}
            <p className="collection-shared-count">{data.total} ký hiệu công khai</p>
            <div className="collection-shared-cta">
              <Button
                type="button"
                disabled={importing || data.total === 0}
                data-testid="shared-import-button"
                onClick={() => void saveCopy()}
              >
                <BookmarkPlus size={20} aria-hidden="true" />
                {importing ? "Đang lưu bộ…" : "Lưu vào bộ sưu tập của tôi"}
              </Button>
            </div>
            <p className="collection-shared-note">
              Bạn nhận một bản độc lập gồm các từ thư viện. Từ riêng, ghi chú và tiến độ của người chia sẻ không được sao chép.
            </p>
            {importError && (
              <p className="hub-error" role="alert" data-testid="shared-import-error">
                {importError}
              </p>
            )}
          </header>

          {!busy && data.items.length === 0 ? (
            <div className="lib-empty" role="status" data-testid="shared-collection-empty">
              <MaterialIcon name="collections_bookmark_outlined" className="size-[58px]" />
              <h3>Bộ chưa có từ khả dụng</h3>
              <p>Các từ có thể đã được gỡ khỏi thư viện.</p>
            </div>
          ) : (
            <div className="learn-word-grid" data-testid="shared-collection-items">
              {data.items.map((item) => {
                const isOpen = expanded === item.id;
                return (
                  <article className="learn-word-card collection-shared-word" key={item.id}>
                    <button
                      type="button"
                      className="collection-shared-toggle"
                      aria-expanded={isOpen}
                      aria-controls={`shared-sample-${item.id}`}
                      onClick={() => setExpanded((prev) => (prev === item.id ? undefined : item.id))}
                    >
                      <CollectionPhoto thumbnail={item.posterPath ?? item.imagePaths[0]} />
                      <span className="collection-shared-word-title">{item.word}</span>
                      <ChevronDown size={20} aria-hidden="true" />
                    </button>
                    <div className="collection-example" id={`shared-sample-${item.id}`} hidden={!isOpen}>
                      {isOpen && <WordPreviewContent word={item} />}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <LearningPager page={data.page} pages={data.pages} busy={busy || importing} change={setPage}>
            <p className="hub-pagination-total">
              {data.total} mục · Trang {data.page}/{data.pages}
            </p>
          </LearningPager>
        </>
      )}

      {reportOpen && <ReportCollectionDialog code={code} close={() => setReportOpen(false)} />}
    </div>
  );
}
