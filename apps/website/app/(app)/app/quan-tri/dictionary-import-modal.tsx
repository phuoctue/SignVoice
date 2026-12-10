"use client";

import { useAdminCopy } from "../../../../lib/i18n/admin-client";
import {EnglishMeaningFields} from "../../../../components/english-meaning-fields";
import type {MeaningEnInput} from "@signvoice/api-client/dictionary-meaning";

import {
	AlertTriangle,
	Check,
	CheckCircle2,
	Download,
	Edit3,
	FileSpreadsheet,
	Pause,
	Play,
	RotateCcw,
	SkipForward,
	Square,
	Upload,
	X,
} from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useAppAccount } from "../../../../components/app-session-guard";
import { notify } from "../../../../lib/notify";
import { AdminBadge, AdminSelectField, ModalDialog } from "./admin-ui";
import {
	buildErrorReportCsv,
	cellToPlainString,
	DICTIONARY_DIFFICULTIES,
	detectImportFileKind,
	dictionaryStatusesFor,
	type ImportCategoryOption,
	type ImportRowFields,
	MAX_IMPORT_CONCURRENCY,
	MAX_IMPORT_FILE_BYTES,
	MAX_IMPORT_ROWS,
	normalizeWordKey,
	parseAndValidateMatrix,
	parseCsvText,
	revalidateImportRows,
	type ValidatedImportRow,
	type ValidationContext,
} from "./dictionary-import-data";
import {
	type AdminAuth,
	type AdminRecord,
	adminStatusLabels,
	decodeAdminPageData,
	decodeAdminRecordList,
	mapAdminApiError,
	recordId,
} from "./quan-tri-data";

const PREVIEW_PAGE_SIZE = 50;
const MIN_REQUEST_SPACING_MS = 120;

type FilterTab = "all" | "valid" | "error";

type ImportRunSummary = {
	added: number;
	skipped: number;
	failed: number;
	cancelled: boolean;
};

function triggerBlobDownload(blob: Blob, filename: string) {
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = filename;
	document.body.appendChild(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function decodeImportCategories(raw: unknown): ImportCategoryOption[] {
	return decodeAdminRecordList(raw)
		.map((c) => ({
			id: recordId(c._id),
			name: typeof c.name === "string" ? c.name.trim() : "",
		}))
		.filter((c) => c.id.length > 0 && c.name.length > 0);
}

function getRowErrorSummary(row: ValidatedImportRow, label: (value: string) => string): string {
	const messages: string[] = [];
	if (row.serverError) messages.push(row.serverError);
	for (const err of Object.values(row.errors)) {
		if (err) messages.push(err);
	}
	return messages.map(label).join(" • ");
}

export function DictionaryImportModal({
	open,
	auth,
	loadedItems,
	onClose,
	onImported,
}: {
	open: boolean;
	auth: AdminAuth;
	loadedItems: readonly AdminRecord[];
	onClose: () => void;
	onImported: () => Promise<void>;
}) {
	const { t: adminT, label: adminLabel } = useAdminCopy();
	const { request } = useAppAccount();
	const fileInputId = useId();
	const fileInputRef = useRef<HTMLInputElement>(null);

	const [categories, setCategories] = useState<ImportCategoryOption[]>([]);
	const [existingWords, setExistingWords] = useState<Set<string>>(
		() => new Set(),
	);
	const [loadingMeta, setLoadingMeta] = useState(false);
	const [metaError, setMetaError] = useState<string | null>(null);
	const [buildingTemplate, setBuildingTemplate] = useState(false);

	const [fileName, setFileName] = useState<string>("");
	const [parsing, setParsing] = useState(false);
	const [parseError, setParseError] = useState<string | null>(null);
	const [dragOver, setDragOver] = useState(false);

	const [rows, setRows] = useState<ValidatedImportRow[]>([]);
	const [filterTab, setFilterTab] = useState<FilterTab>("all");
	const [previewPage, setPreviewPage] = useState(1);
	const [editingRowId, setEditingRowId] = useState<string | null>(null);
	const [draftFields, setDraftFields] = useState<ImportRowFields | null>(null);

	const [running, setRunning] = useState(false);
	const [paused, setPaused] = useState(false);
	const [progressDone, setProgressDone] = useState(0);
	const [progressTotal, setProgressTotal] = useState(0);
	const [summary, setSummary] = useState<ImportRunSummary | null>(null);

	const pausedRef = useRef(false);
	const cancelRef = useRef(false);
	const resumeResolversRef = useRef<Array<() => void>>([]);
	const didImportAnyRef = useRef(false);

	const canPublish = auth.can("content:publish");
	const origin =
		typeof window !== "undefined"
			? window.location.origin
			: "https://signvoice.local";

	const validationContext = useMemo<ValidationContext>(
		() => ({
			categories,
			existingWords,
			canPublish,
			origin,
		}),
		[categories, existingWords, canPublish, origin],
	);

	// Load active categories and known dictionary words when modal opens
	useEffect(() => {
		if (!open) return;
		let active = true;
		setLoadingMeta(true);
		setMetaError(null);

		const initialWords = new Set<string>();
		for (const item of loadedItems) {
			if (typeof item.word === "string" && item.word.trim()) {
				initialWords.add(normalizeWordKey(item.word));
			}
		}
		setExistingWords(initialWords);

		Promise.all([
			request("/api/v1/categories", decodeImportCategories),
			request("/api/v1/admin/dictionary?page=1&limit=100", (raw) =>
				decodeAdminPageData(raw, "dictionary"),
			).catch(() => null),
		])
			.then(([nextCats, dictPage]) => {
				if (!active) return;
				setCategories(nextCats);

				if (dictPage) {
					const merged = new Set(initialWords);
					for (const item of dictPage.items) {
						if (typeof item.word === "string" && item.word.trim()) {
							merged.add(normalizeWordKey(item.word));
						}
					}
					setExistingWords(merged);
				}
			})
			.catch((err) => {
				if (!active) return;
				setMetaError(
					mapAdminApiError(
						err,
						adminT("couldnTLoadCategoriesTryAgain"),
						"load",
					),
				);
			})
			.finally(() => {
				if (active) setLoadingMeta(false);
			});

		return () => {
			active = false;
		};
	}, [open, loadedItems, request, adminT]);

	// Re-validate rows if categories/existingWords finish loading after file selection
	useEffect(() => {
		if (!open) return;
		setRows((prev) =>
			prev.length === 0 ? prev : revalidateImportRows(prev, validationContext),
		);
	}, [open, validationContext]);

	function resetModalState() {
		setFileName("");
		setParsing(false);
		setParseError(null);
		setDragOver(false);
		setRows([]);
		setFilterTab("all");
		setPreviewPage(1);
		setEditingRowId(null);
		setDraftFields(null);
		setRunning(false);
		setPaused(false);
		setProgressDone(0);
		setProgressTotal(0);
		setSummary(null);
		pausedRef.current = false;
		cancelRef.current = false;
		resumeResolversRef.current = [];
	}

	function handleRequestClose() {
		if (running) return;
		const shouldRefresh = didImportAnyRef.current;
		didImportAnyRef.current = false;
		resetModalState();
		onClose();
		if (shouldRefresh) {
			void onImported();
		}
	}

	async function handleDownloadTemplate() {
		if (buildingTemplate) return;
		setBuildingTemplate(true);
		setMetaError(null);
		try {
			// Re-read categories so the dropdowns match the web at this moment.
			const [latest, { buildImportTemplateXlsx, XLSX_MIME_TYPE }] =
				await Promise.all([
					request("/api/v1/categories", decodeImportCategories),
					import("./dictionary-import-xlsx"),
				]);
			setCategories(latest);
			if (latest.length === 0) {
				setMetaError(adminT("createAnActiveCategoryBeforeDownloadingTheTemplate"));
				return;
			}
			triggerBlobDownload(
				new Blob(
					[
						buildImportTemplateXlsx({
							categoryNames: latest.map((c) => c.name),
							canPublish,
						}),
					],
					{ type: XLSX_MIME_TYPE },
				),
				"mau-nhap-tu-dien-signvoice.xlsx",
			);
		} catch (err) {
			setMetaError(
				mapAdminApiError(err, adminT("couldnTCreateTheTemplateTryAgain"), "load"),
			);
		} finally {
			setBuildingTemplate(false);
		}
	}

	async function handleSelectedFile(file: File | null | undefined) {
		if (!file || running) return;
		setParseError(null);
		setSummary(null);
		setEditingRowId(null);
		setDraftFields(null);
		setFileName(file.name);

		if (file.size === 0) {
			setParseError(adminT("theFileIsEmptyChooseAFileContaining"));
			setRows([]);
			return;
		}
		if (file.size > MAX_IMPORT_FILE_BYTES) {
			setParseError(adminT("theFileExceeds2MbSplitTheFile"));
			setRows([]);
			return;
		}

		setParsing(true);
		try {
			const buffer = await file.arrayBuffer();
			const bytes = new Uint8Array(buffer);
			const detected = detectImportFileKind(bytes);

			if (detected.kind === "error") {
				setParseError(detected.message);
				setRows([]);
				return;
			}

			let matrix: unknown[][];
			if (detected.kind === "csv") {
				matrix = parseCsvText(detected.text);
			} else {
				// Lazy-load read-excel-file/browser ONLY when an .xlsx file is opened.
				const { readSheet } = await import("read-excel-file/browser");
				const sheetRows = await readSheet(bytes, 1, { trim: true });
				matrix = sheetRows.map((row) =>
					row.map((cell) => cellToPlainString(cell)),
				);
			}

			const parsed = parseAndValidateMatrix(matrix, validationContext);
			if (!parsed.ok) {
				setParseError(parsed.message);
				setRows([]);
				return;
			}
			setRows(parsed.rows);
			setFilterTab("all");
			setPreviewPage(1);
		} catch {
			setParseError(
				adminT("couldnTReadTheFileCheckThatIt"),
			);
			setRows([]);
		} finally {
			setParsing(false);
			if (fileInputRef.current) fileInputRef.current.value = "";
		}
	}

	function startInlineEdit(row: ValidatedImportRow) {
		if (running || row.status === "imported") return;
		setEditingRowId(row.rowId);
		setDraftFields({ ...row.fields });
	}

	function saveInlineEdit() {
		if (!editingRowId || !draftFields) return;
		setRows((prev) => {
			const updated = prev.map((row) =>
				row.rowId === editingRowId
					? {
							...row,
							fields: { ...draftFields },
							serverError: undefined,
							status:
								row.status === "skipped"
									? ("skipped" as const)
									: ("valid" as const),
						}
					: row,
			);
			return revalidateImportRows(updated, validationContext);
		});
		setEditingRowId(null);
		setDraftFields(null);
	}

	function toggleSkipRow(rowId: string) {
		if (running) return;
		if (editingRowId === rowId) {
			setEditingRowId(null);
			setDraftFields(null);
		}
		setRows((prev) => {
			const updated = prev.map((row) => {
				if (row.rowId !== rowId || row.status === "imported") return row;
				return {
					...row,
					status:
						row.status === "skipped"
							? ("valid" as const)
							: ("skipped" as const),
				};
			});
			return revalidateImportRows(updated, validationContext);
		});
	}

	const waitIfPaused = useCallback(async () => {
		if (!pausedRef.current || cancelRef.current) return;
		await new Promise<void>((resolve) => {
			resumeResolversRef.current.push(resolve);
		});
	}, []);

	function handleTogglePause() {
		if (!running) return;
		const next = !pausedRef.current;
		pausedRef.current = next;
		setPaused(next);
		if (!next) {
			const resolvers = resumeResolversRef.current.splice(0);
			for (const resolve of resolvers) resolve();
		}
	}

	function handleCancelImport() {
		if (!running) return;
		cancelRef.current = true;
		pausedRef.current = false;
		setPaused(false);
		const resolvers = resumeResolversRef.current.splice(0);
		for (const resolve of resolvers) resolve();
	}

	async function runImportBatch(targetRowIds: string[]) {
		if (running || targetRowIds.length === 0) return;
		const queue = [...targetRowIds];
		const rowMap = new Map(rows.map((r) => [r.rowId, r]));

		setEditingRowId(null);
		setDraftFields(null);
		setSummary(null);
		setRunning(true);
		setPaused(false);
		pausedRef.current = false;
		cancelRef.current = false;
		setProgressDone(0);
		setProgressTotal(queue.length);

		let completed = 0;
		let addedInRun = 0;
		let failedInRun = 0;
		let lastDispatchAt = 0;
		const addedWords = new Set<string>();
		const processedIds = new Set<string>();

		async function waitRateSlot() {
			const now = Date.now();
			const waitMs = Math.max(0, lastDispatchAt + MIN_REQUEST_SPACING_MS - now);
			lastDispatchAt = now + waitMs;
			if (waitMs > 0) {
				await new Promise((resolve) => setTimeout(resolve, waitMs));
			}
		}

		async function worker() {
			while (queue.length > 0) {
				if (cancelRef.current) return;
				await waitIfPaused();
				if (cancelRef.current) return;

				const rowId = queue.shift();
				if (!rowId) return;
				const currentRow = rowMap.get(rowId);
				if (!currentRow?.payload) continue;

				setRows((prev) =>
					prev.map((r) =>
						r.rowId === rowId
							? { ...r, status: "importing", serverError: undefined }
							: r,
					),
				);

				await waitRateSlot();
				if (cancelRef.current) {
					setRows((prev) =>
						prev.map((r) =>
							r.rowId === rowId ? { ...r, status: "valid" } : r,
						),
					);
					return;
				}

				try {
					await request(
						"/api/v1/admin/dictionary",
						(raw) => (raw && typeof raw === "object" ? raw : {}),
						{
							method: "POST",
							body: currentRow.payload,
						},
					);
					processedIds.add(rowId);
					addedInRun += 1;
					didImportAnyRef.current = true;
					addedWords.add(normalizeWordKey(currentRow.payload.word));
					setRows((prev) =>
						prev.map((r) =>
							r.rowId === rowId
								? { ...r, status: "imported", serverError: undefined }
								: r,
						),
					);
				} catch (err) {
					processedIds.add(rowId);
					failedInRun += 1;
					const status =
						err && typeof err === "object" && "status" in err
							? Number((err as { status?: unknown }).status)
							: 0;
					const message =
						status === 429
							? adminT("serverRateLimitReached429TryAgainLater")
							: mapAdminApiError(
									err,
									adminT("couldnTSaveThisRowCheckItsData"),
									"save",
								);
					setRows((prev) =>
						prev.map((r) =>
							r.rowId === rowId
								? { ...r, status: "failed", serverError: message }
								: r,
						),
					);
					if (status === 429) {
						await new Promise((resolve) => setTimeout(resolve, 1200));
					}
				} finally {
					completed += 1;
					setProgressDone(completed);
				}
			}
		}

		const workerCount = Math.min(MAX_IMPORT_CONCURRENCY, queue.length);
		await Promise.all(Array.from({ length: workerCount }, () => worker()));

		if (addedWords.size > 0) {
			setExistingWords((prev) => {
				const next = new Set(prev);
				for (const w of addedWords) next.add(w);
				return next;
			});
		}

		const unprocessedCancelled = cancelRef.current
			? targetRowIds.filter((id) => !processedIds.has(id)).length
			: 0;
		const skippedCount =
			rows.filter((r) => r.status === "skipped").length + unprocessedCancelled;
		const invalidCount = rows.filter((r) => r.status === "invalid").length;

		setRunning(false);
		setPaused(false);
		pausedRef.current = false;
		setSummary({
			added: addedInRun,
			skipped: skippedCount,
			failed: failedInRun + invalidCount,
			cancelled: cancelRef.current,
		});

		if (addedInRun > 0) {
			notify.success(adminT("importedValueDictionaryEntries", { v0: String(addedInRun) }));
			void onImported();
		}
	}

	function handleStartImport() {
		const validIds = rows
			.filter((r) => r.status === "valid" && r.payload !== null)
			.map((r) => r.rowId);
		void runImportBatch(validIds);
	}

	function handleRetryFailed() {
		const retryIds = rows
			.filter((r) => r.status === "failed" && r.payload !== null)
			.map((r) => r.rowId);
		void runImportBatch(retryIds);
	}

	function handleDownloadErrors() {
		const errorRows = rows.filter(
			(r) => r.status === "invalid" || r.status === "failed",
		);
		if (errorRows.length === 0) return;
		const csv = buildErrorReportCsv(errorRows);
		triggerBlobDownload(
			new Blob([csv], { type: "text/csv;charset=utf-8" }),
			"dong-loi-nhap-tu-dien.csv",
		);
	}

	const stats = useMemo(() => {
		let valid = 0;
		let invalid = 0;
		let skipped = 0;
		let imported = 0;
		let failed = 0;
		for (const row of rows) {
			if (row.status === "valid") valid++;
			else if (row.status === "invalid") invalid++;
			else if (row.status === "skipped") skipped++;
			else if (row.status === "imported") imported++;
			else if (row.status === "failed") failed++;
		}
		return {
			total: rows.length,
			valid,
			invalid,
			skipped,
			imported,
			failed,
			errorTotal: invalid + failed,
		};
	}, [rows]);

	const filteredRows = useMemo(() => {
		if (filterTab === "valid") {
			return rows.filter(
				(r) =>
					r.status === "valid" ||
					r.status === "imported" ||
					r.status === "importing",
			);
		}
		if (filterTab === "error") {
			return rows.filter((r) => r.status === "invalid" || r.status === "failed");
		}
		return rows;
	}, [rows, filterTab]);

	const totalPreviewPages = Math.max(
		1,
		Math.ceil(filteredRows.length / PREVIEW_PAGE_SIZE),
	);
	const clampedPreviewPage = Math.min(previewPage, totalPreviewPages);
	const visibleRows = filteredRows.slice(
		(clampedPreviewPage - 1) * PREVIEW_PAGE_SIZE,
		clampedPreviewPage * PREVIEW_PAGE_SIZE,
	);

	if (!open) return null;

	return (
		<ModalDialog
			open={open}
			onClose={handleRequestClose}
			canClose={!running}
			dismissOnBackdrop={!running}
			ariaLabel={adminT("importDictionaryFromExcelOrCsv")}
			testId="dict-import-dialog"
			panelClassName="qt-dialog qt-import-dialog"
		>
			<div className="qt-import-head">
				<div>
					<h2>{adminT("importDictionaryFromExcelCsv")}</h2>
					<p>
						{adminT("downloadTheTemplateWithDropdownsForCurrentCategories")}</p>
				</div>
				<button
					type="button"
					className="qt-icon-btn"
					aria-label={adminT("closeDictionaryImportDialog")}
					disabled={running}
					data-testid="dict-import-close"
					onClick={handleRequestClose}
				>
					<X size={20} aria-hidden="true" />
				</button>
			</div>

			{metaError && (
				<div className="qt-error-card mt-3" role="alert">
					<div className="qt-error-msg">
						<AlertTriangle size={18} aria-hidden="true" />
						<span>{adminLabel(metaError)}</span>
					</div>
				</div>
			)}

			{/* Template downloads + Drop zone */}
			<div className="qt-import-toolbar">
				<div className="qt-import-templates">
					<span className="qt-import-label">{adminT("template")}</span>
					<button
						type="button"
						className="qt-btn qt-btn-outline qt-btn-sm"
						disabled={running || loadingMeta || buildingTemplate}
						data-testid="dict-import-template-xlsx"
						onClick={() => void handleDownloadTemplate()}
					>
						<Download size={15} aria-hidden="true" />
						<span>
							{buildingTemplate ? adminT("generating") : adminT("downloadTemplateXlsx")}
						</span>
					</button>
				</div>
				<span className="qt-field-hint">
					{adminT("2MbLimitMaximum")}{" "}{MAX_IMPORT_ROWS.toLocaleString("vi-VN")} {" "}{adminT("rows")}</span>
			</div>

			{/* biome-ignore lint/a11y/noStaticElementInteractions: Drag-and-drop dropzone supplements the accessible file input label inside. */}
			<div
				className={`qt-import-dropzone${dragOver ? " is-dragover" : ""}`}
				onDragOver={(e) => {
					e.preventDefault();
					if (!running) setDragOver(true);
				}}
				onDragLeave={() => setDragOver(false)}
				onDrop={(e) => {
					e.preventDefault();
					setDragOver(false);
					if (running) return;
					const file = e.dataTransfer.files?.[0];
					void handleSelectedFile(file);
				}}
			>
				<FileSpreadsheet
					size={28}
					className="text-primary shrink-0"
					aria-hidden="true"
				/>
				<div className="qt-import-drop-copy">
					<strong>
						{fileName
							? adminT("selectedValue", { v0: String(fileName) })
							: adminT("dropAnXlsxOrCsvFileHere")}
					</strong>
					<span>
						{adminT("supportedColumnsTCMTNhNgh")}</span>
				</div>
				<label
					htmlFor={fileInputId}
					className={`qt-btn qt-btn-soft qt-btn-sm${running || parsing ? " opacity-60 pointer-events-none" : ""}`}
				>
					<Upload size={15} aria-hidden="true" />
					<span>{parsing ? adminT("reading") : adminT("chooseFile")}</span>
				</label>
				<input
					ref={fileInputRef}
					id={fileInputId}
					type="file"
					accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
					className="sr-only"
					disabled={running || parsing}
					data-testid="dict-import-file-input"
					onChange={(e) => void handleSelectedFile(e.currentTarget.files?.[0])}
				/>
			</div>

			{parseError && (
				<div
					className="qt-error-card mt-3"
					role="alert"
					data-testid="dict-import-parse-error"
				>
					<div className="qt-error-msg">
						<AlertTriangle size={18} aria-hidden="true" />
						<span>{adminLabel(parseError)}</span>
					</div>
				</div>
			)}

			{/* Progress bar when importing */}
			{(running || progressTotal > 0) && (
				<div
					className="qt-import-progress-box"
					data-testid="dict-import-progress"
				>
					<div className="qt-import-progress-head">
						<span>
							{running
								? paused
									? adminT("pausingImport")
									: adminT("importingValueValue", { v0: String(progressDone), v1: String(progressTotal) })
								: adminT("processedValueValueRows", { v0: String(progressDone), v1: String(progressTotal) })}
						</span>
						<span>
							{progressTotal > 0
								? `${Math.round((progressDone / progressTotal) * 100)}%`
								: "0%"}
						</span>
					</div>
					<div
						className="qt-import-bar-track"
						role="progressbar"
						aria-label={adminT("dictionaryImportProgress")}
						aria-valuemin={0}
						aria-valuemax={progressTotal}
						aria-valuenow={progressDone}
					>
						<div
							className="qt-import-bar-fill"
							style={{
								width: `${progressTotal > 0 ? Math.min(100, (progressDone / progressTotal) * 100) : 0}%`,
							}}
						/>
					</div>
					{running && (
						<div className="qt-import-run-controls">
							<button
								type="button"
								className="qt-btn qt-btn-outline qt-btn-sm"
								data-testid="dict-import-pause"
								onClick={handleTogglePause}
							>
								{paused ? (
									<>
										<Play size={14} aria-hidden="true" />
										<span>{adminT("continue")}</span>
									</>
								) : (
									<>
										<Pause size={14} aria-hidden="true" />
										<span>{adminT("pause")}</span>
									</>
								)}
							</button>
							<button
								type="button"
								className="qt-btn qt-btn-danger-outline qt-btn-sm"
								data-testid="dict-import-cancel-run"
								onClick={handleCancelImport}
							>
								<Square size={14} aria-hidden="true" />
								<span>{adminT("cancelImport")}</span>
							</button>
						</div>
					)}
				</div>
			)}

			{/* Result summary */}
			{summary && !running && (
				<div
					className="qt-import-summary"
					role="status"
					data-testid="dict-import-summary"
				>
					<div className="qt-import-summary-text">
						<CheckCircle2 size={18} aria-hidden="true" />
						<span>
							{summary.cancelled ? adminT("importStopped") : adminT("results")}
							<strong>{adminT("added")}{" "}{summary.added}</strong> ·{" "}
							<strong>{adminT("dismiss")}{" "}{summary.skipped}</strong> ·{" "}
							<strong>{adminT("error")}{" "}{summary.failed}</strong>
						</span>
					</div>
					<div className="qt-import-summary-actions">
						{stats.failed > 0 && (
							<button
								type="button"
								className="qt-btn qt-btn-soft qt-btn-sm"
								data-testid="dict-import-retry-failed"
								onClick={handleRetryFailed}
							>
								<RotateCcw size={14} aria-hidden="true" />
								<span>{adminT("tryAgain")}{" "}{stats.failed} {" "}{adminT("invalidRows")}</span>
							</button>
						)}
						{stats.errorTotal > 0 && (
							<button
								type="button"
								className="qt-btn qt-btn-outline qt-btn-sm"
								data-testid="dict-import-download-errors"
								onClick={handleDownloadErrors}
							>
								<Download size={14} aria-hidden="true" />
								<span>{adminT("downloadErrorsCsv")}</span>
							</button>
						)}
					</div>
				</div>
			)}

			{/* Preview table */}
			{rows.length > 0 && (
				<div className="qt-import-preview" data-testid="dict-import-preview">
					<div className="qt-import-preview-head">
						<div className="qt-import-tabs" role="tablist" aria-label={adminT("filterPreviewRows")}>
							<button
								type="button"
								role="tab"
								aria-selected={filterTab === "all"}
								className={`qt-import-tab${filterTab === "all" ? " is-active" : ""}`}
								data-testid="dict-import-tab-all"
								onClick={() => {
									setFilterTab("all");
									setPreviewPage(1);
								}}
							>
								{adminT("all370")}{stats.total})
							</button>
							<button
								type="button"
								role="tab"
								aria-selected={filterTab === "valid"}
								className={`qt-import-tab${filterTab === "valid" ? " is-active" : ""}`}
								data-testid="dict-import-tab-valid"
								onClick={() => {
									setFilterTab("valid");
									setPreviewPage(1);
								}}
							>
								{adminT("valid")}{stats.valid + stats.imported})
							</button>
							<button
								type="button"
								role="tab"
								aria-selected={filterTab === "error"}
								className={`qt-import-tab${filterTab === "error" ? " is-active" : ""}`}
								data-testid="dict-import-tab-error"
								onClick={() => {
									setFilterTab("error");
									setPreviewPage(1);
								}}
							>
								{adminT("errors")}{stats.errorTotal})
							</button>
						</div>
						{stats.errorTotal > 0 && !summary && (
							<button
								type="button"
								className="qt-btn qt-btn-outline qt-btn-sm"
								disabled={running}
								data-testid="dict-import-download-errors"
								onClick={handleDownloadErrors}
							>
								<Download size={14} aria-hidden="true" />
								<span>{adminT("downloadInvalidRowsCsv")}</span>
							</button>
						)}
					</div>

					{/* Inline Quick Editor panel when editing a specific row */}
					{editingRowId && draftFields && (
						<div
							className="qt-import-inline-editor"
							data-testid="dict-import-inline-editor"
						>
							<div className="qt-import-inline-head">
								<strong>
									{adminT("quickEditRow")}{" "}
									{rows.find((r) => r.rowId === editingRowId)?.rowNumber}
								</strong>
								<div className="flex items-center gap-2">
									<button
										type="button"
										className="qt-btn qt-btn-outline qt-btn-sm"
										onClick={() => {
											setEditingRowId(null);
											setDraftFields(null);
										}}
									>
										{adminT("cancel")}</button>
									<button
										type="button"
										className="qt-btn qt-btn-primary qt-btn-sm"
										data-testid="dict-import-inline-save"
										onClick={saveInlineEdit}
									>
										<Check size={14} aria-hidden="true" />
										<span>{adminT("apply")}</span>
									</button>
								</div>
							</div>
							<div className="qt-import-inline-grid">
								<label className="qt-field">
									<span className="qt-field-label">{adminT("wordPhrase")}</span>
									<input
										type="text"
										className="qt-import-mini-input"
										data-testid="dict-import-edit-word"
										value={draftFields.word}
										onChange={(e) =>
											setDraftFields((prev) =>
												prev ? { ...prev, word: e.currentTarget.value } : prev,
											)
										}
									/>
								</label>
								<label className="qt-field">
									<span className="qt-field-label">{adminT("definition")}</span>
									<input
										type="text"
										className="qt-import-mini-input"
										data-testid="dict-import-edit-definition"
										value={draftFields.definition}
										onChange={(e) =>
											setDraftFields((prev) =>
												prev
													? { ...prev, definition: e.currentTarget.value }
													: prev,
											)
										}
									/>
								</label>
                <EnglishMeaningFields value={{text: draftFields.meaningEn ?? "", source: (draftFields.meaningEnSource || "IMPORT") as MeaningEnInput["source"], status: (draftFields.meaningEnStatus || "DRAFT") as MeaningEnInput["status"]}}
                  onChange={value => setDraftFields(prev => prev ? {...prev, meaningEn: value.text, meaningEnSource: value.source, meaningEnStatus: value.status} : prev)} />
								<div className="qt-field">
									<AdminSelectField
										label={adminT("category")}
										value={draftFields.category}
										testId="dict-import-edit-category"
										options={categories.map((c) => ({
											value: c.name,
											label: c.name,
										}))}
										onChange={(val) =>
											setDraftFields((prev) =>
												prev ? { ...prev, category: val } : prev,
											)
										}
									/>
								</div>
								<div className="qt-field">
									<AdminSelectField
										label={adminT("difficulty")}
										value={draftFields.difficulty || adminT("beginner")}
										testId="dict-import-edit-difficulty"
										options={DICTIONARY_DIFFICULTIES.map((d) => ({
											value: adminStatusLabels[d] ?? d,
											label: adminStatusLabels[d] ?? d,
										}))}
										onChange={(val) =>
											setDraftFields((prev) =>
												prev ? { ...prev, difficulty: val } : prev,
											)
										}
									/>
								</div>
								<label className="qt-field">
									<span className="qt-field-label">{adminT("videoUrlLabel")}</span>
									<input
										type="text"
										className="qt-import-mini-input"
										data-testid="dict-import-edit-videoUrl"
										value={draftFields.videoUrl}
										onChange={(e) =>
											setDraftFields((prev) =>
												prev
													? { ...prev, videoUrl: e.currentTarget.value }
													: prev,
											)
										}
									/>
								</label>
								<label className="qt-field">
									<span className="qt-field-label">{adminT("imageUrl")}</span>
									<input
										type="text"
										className="qt-import-mini-input"
										data-testid="dict-import-edit-thumbnailUrl"
										value={draftFields.thumbnailUrl}
										onChange={(e) =>
											setDraftFields((prev) =>
												prev
													? { ...prev, thumbnailUrl: e.currentTarget.value }
													: prev,
											)
										}
									/>
								</label>
								<label className="qt-field">
									<span className="qt-field-label">{adminT("keywords")}</span>
									<input
										type="text"
										className="qt-import-mini-input"
										value={draftFields.tags}
										onChange={(e) =>
											setDraftFields((prev) =>
												prev ? { ...prev, tags: e.currentTarget.value } : prev,
											)
										}
									/>
								</label>
								<label className="qt-field">
									<span className="qt-field-label">{adminT("example")}</span>
									<input
										type="text"
										className="qt-import-mini-input"
										value={draftFields.usageExample}
										onChange={(e) =>
											setDraftFields((prev) =>
												prev
													? { ...prev, usageExample: e.currentTarget.value }
													: prev,
											)
										}
									/>
								</label>
								<div className="qt-field">
									<AdminSelectField
										label={adminT("status")}
										value={
											draftFields.status ||
											(canPublish ? adminT("published") : adminT("unpublished"))
										}
										testId="dict-import-edit-status"
										options={dictionaryStatusesFor(canPublish).map((st) => ({
											value: adminStatusLabels[st] ?? st,
											label: adminStatusLabels[st] ?? st,
										}))}
										onChange={(val) =>
											setDraftFields((prev) =>
												prev ? { ...prev, status: val } : prev,
											)
										}
									/>
								</div>
							</div>
						</div>
					)}

					<div className="qt-table-scroll qt-import-table-wrap">
						<table className="qt-table qt-import-table" aria-label={adminT("importPreviewTable")}>
							<thead>
								<tr>
									<th>{adminT("row")}</th>
									<th>{adminT("status")}</th>
									<th>{adminT("wordPhrase")}</th>
									<th>{adminT("category")}</th>
									<th>{adminT("videoUrlLabel")}</th>
									<th>{adminT("detailsErrors")}</th>
									<th className="qt-col-right">{adminT("actions")}</th>
								</tr>
							</thead>
							<tbody>
								{visibleRows.map((row) => {
									const errText = getRowErrorSummary(row, adminLabel);
									const badge =
										row.status === "imported"
											? { variant: "green" as const, label: adminT("added") }
											: row.status === "importing"
												? { variant: "blue" as const, label: adminT("importing") }
												: row.status === "valid"
													? { variant: "teal" as const, label: adminT("valid383") }
													: row.status === "skipped"
														? { variant: "neutral" as const, label: adminT("dismiss") }
														: { variant: "red" as const, label: adminT("error") };

									return (
										<tr
											key={row.rowId}
											className={
												row.status === "invalid" || row.status === "failed"
													? "qt-import-row-error"
													: row.status === "skipped"
														? "qt-import-row-skipped"
														: undefined
											}
											data-testid={`dict-import-row-${row.rowNumber}`}
											data-row-status={row.status}
										>
											<td>{row.rowNumber}</td>
											<td>
												<AdminBadge variant={badge.variant}>
													{adminLabel(badge.label)}
												</AdminBadge>
											</td>
											<td>
												<div className="qt-import-cell-strong">
													{row.fields.word || "—"}
												</div>
												{row.fields.definition && (
													<div className="qt-import-cell-sub">
														{row.fields.definition}
													</div>
												)}
											</td>
											<td>{row.fields.category || "—"}</td>
											<td>
												<span className="qt-import-cell-url">
													{row.fields.videoUrl || "—"}
												</span>
											</td>
											<td>
												{errText ? (
													<span className="qt-field-error">{adminLabel(errText)}</span>
												) : (
													<span className="qt-cell-muted">
														{adminLabel(row.payload
															? `${adminStatusLabels[row.payload.difficulty] ?? row.payload.difficulty} · ${adminStatusLabels[row.payload.status] ?? row.payload.status}`
															: "—")}
													</span>
												)}
											</td>
											<td className="qt-col-right">
												<div className="qt-row-actions">
													{row.status !== "imported" && (
														<button
															type="button"
															className="qt-btn qt-btn-outline qt-btn-sm"
															disabled={running}
															aria-label={adminT("editRowValue", { v0: String(row.rowNumber) })}
															data-testid={`dict-import-edit-btn-${row.rowNumber}`}
															onClick={() => startInlineEdit(row)}
														>
															<Edit3 size={14} aria-hidden="true" />
															<span>{adminT("edit")}</span>
														</button>
													)}
													{row.status !== "imported" && (
														<button
															type="button"
															className="qt-btn qt-btn-text qt-btn-sm"
															disabled={running}
															aria-label={
																row.status === "skipped"
																	? adminT("restoreRowValue", { v0: String(row.rowNumber) })
																	: adminT("skipRowValue", { v0: String(row.rowNumber) })
															}
															data-testid={`dict-import-skip-btn-${row.rowNumber}`}
															onClick={() => toggleSkipRow(row.rowId)}
														>
															<SkipForward size={14} aria-hidden="true" />
															<span>
																{row.status === "skipped" ? adminT("restore") : adminT("skip")}
															</span>
														</button>
													)}
												</div>
											</td>
										</tr>
									);
								})}
							</tbody>
						</table>
					</div>

					{totalPreviewPages > 1 && (
						<div className="qt-pager mt-2">
							<span className="qt-pager-info">
								{adminT("pageLabel")}{clampedPreviewPage} / {totalPreviewPages} (
								{filteredRows.length} {" "}{adminT("rows389")}</span>
							<div className="qt-pager-btns">
								<button
									type="button"
									className="qt-btn qt-btn-outline qt-btn-sm"
									disabled={clampedPreviewPage <= 1}
									onClick={() => setPreviewPage((p) => Math.max(1, p - 1))}
								>
									{adminT("previous")}</button>
								<button
									type="button"
									className="qt-btn qt-btn-outline qt-btn-sm"
									disabled={clampedPreviewPage >= totalPreviewPages}
									onClick={() =>
										setPreviewPage((p) => Math.min(totalPreviewPages, p + 1))
									}
								>
									{adminT("nextLabel")}</button>
							</div>
						</div>
					)}
				</div>
			)}

			<div className="qt-dialog-actions">
				<button
					type="button"
					className="qt-btn qt-btn-outline"
					disabled={running}
					data-testid="dict-import-close-footer"
					onClick={handleRequestClose}
				>
					{adminT("close")}</button>
				<button
					type="button"
					className="qt-btn qt-btn-primary"
					disabled={running || parsing || stats.valid === 0}
					data-testid="dict-import-submit"
					onClick={handleStartImport}
				>
					<Upload size={16} aria-hidden="true" />
					<span>
						{running
							? adminT("importingValueValue", { v0: String(progressDone), v1: String(progressTotal) })
							: adminT("importValueValidRows", { v0: String(stats.valid) })}
					</span>
				</button>
			</div>
		</ModalDialog>
	);
}
