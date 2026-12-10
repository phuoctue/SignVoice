import {validateMeaningText, type MeaningEnInput} from "@signvoice/api-client/dictionary-meaning";

/**
 * Pure client-side parser, validator, safety checker,
 * and CSV-injection-safe error exporter for bulk dictionary import (.xlsx / .csv).
 * Zero React/DOM dependencies so it can be unit-tested directly in Node.
 */

export const MAX_IMPORT_FILE_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_IMPORT_ROWS = 2000;
export const MAX_XLSX_UNCOMPRESSED_BYTES = 20 * 1024 * 1024; // 20 MB anti-zip-bomb limit
export const MAX_ZIP_ENTRIES = 200;
export const MAX_IMPORT_CONCURRENCY = 3;

export const IMPORT_TEMPLATE_HEADERS = [
	"Từ/cụm từ",
	"Định nghĩa",
	"Danh mục",
	"Độ khó",
	"URL video",
	"URL ảnh",
	"Từ khóa",
	"Ví dụ",
	"Trạng thái",
  "Nghĩa tiếng Anh", "Nguồn nghĩa tiếng Anh", "Duyệt nghĩa tiếng Anh",
] as const;

/** Shared by the add-word form, the import editor and the .xlsx template. */
export const DICTIONARY_DIFFICULTIES = [
	"BEGINNER",
	"INTERMEDIATE",
	"ADVANCED",
] as const;
export const DICTIONARY_STATUSES = ["DRAFT", "PUBLISHED", "ARCHIVED"] as const;

export function dictionaryStatusesFor(canPublish: boolean) {
	return DICTIONARY_STATUSES.filter((st) => canPublish || st !== "PUBLISHED");
}

export type ImportFieldKey =
	| "word"
  | "meaningEn" | "meaningEnSource" | "meaningEnStatus"
	| "definition"
	| "category"
	| "difficulty"
	| "videoUrl"
	| "thumbnailUrl"
	| "tags"
	| "usageExample"
	| "status";

export type ImportCategoryOption = {
	id: string;
	name: string;
};

export type ImportRowFields = {
  meaningEn?: string;
  meaningEnSource?: string;
  meaningEnStatus?: string;
	word: string;
	definition: string;
	category: string;
	difficulty: string;
	videoUrl: string;
	thumbnailUrl: string;
	tags: string;
	usageExample: string;
	status: string;
};

export type ImportRowPayload = {
  meaningEn?: MeaningEnInput;
	word: string;
	definition: string;
	categoryId: string;
	difficulty: (typeof DICTIONARY_DIFFICULTIES)[number];
	videoUrl: string;
	thumbnailUrl: string;
	tags: string[];
	usageExample: string;
	status: (typeof DICTIONARY_STATUSES)[number];
};

export type ImportRowStatus =
	| "valid"
	| "invalid"
	| "skipped"
	| "importing"
	| "imported"
	| "failed";

export type ValidatedImportRow = {
	rowId: string;
	rowNumber: number; // 1-based row index in source file (excluding header = row 2+)
	fields: ImportRowFields;
	errors: Partial<Record<ImportFieldKey, string>>;
	duplicateWarning?: string;
	payload: ImportRowPayload | null;
	status: ImportRowStatus;
	serverError?: string;
};

export type DetectedFileKind =
	| { kind: "xlsx" }
	| { kind: "csv"; text: string }
	| { kind: "error"; message: string };

const SAFE_SIGN_MEDIA_PATTERN =
	/^\/sign-media\/(?!.*(?:\.\.|%2e|%2f|%5c))[^\s"'<>\\]+$/i;

const FORMULA_LEADING_PATTERN = /^[\t\r ]*=/;
const DANGEROUS_FORMULA_PREFIX_PATTERN =
	/^[\t\r ]*[+\-@](?:[A-Za-z_][A-Za-z0-9_.]*\(|cmd\b|powershell\b|https?:)/i;
const CSV_INJECTION_PREFIX_PATTERN = /^[\t\r ]*[=+\-@]|^[\t\r]/;

export function stripVietnameseDiacritics(input: string): string {
	return input
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.replace(/đ/g, "d")
		.replace(/Đ/g, "D");
}

function normalizeHeaderToken(raw: string): string {
	return stripVietnameseDiacritics(raw)
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "");
}

function normalizeLookupText(raw: string): string {
	return stripVietnameseDiacritics(raw)
		.trim()
		.toLowerCase()
		.replace(/\s+/g, " ");
}

export function normalizeWordKey(word: string): string {
	return word.trim().toLocaleLowerCase("vi-VN").replace(/\s+/g, " ");
}

/** Converts any spreadsheet cell value to safe plain text (strips NUL and C0 control chars except tab/LF). */
export function cellToPlainString(value: unknown): string {
	if (value === null || value === undefined) return "";
	let raw: string;
	if (typeof value === "string") {
		raw = value;
	} else if (typeof value === "number") {
		raw = Number.isFinite(value) ? String(value) : "";
	} else if (typeof value === "boolean") {
		raw = value ? "true" : "false";
	} else if (value instanceof Date) {
		raw = Number.isNaN(value.getTime()) ? "" : value.toISOString();
	} else {
		raw = String(value);
	}
	// Strip control characters except \t (0x09) and \n (0x0A)
	let cleaned = "";
	for (let i = 0; i < raw.length; i++) {
		const code = raw.charCodeAt(i);
		if (code === 0x09 || code === 0x0a || (code >= 0x20 && code !== 0x7f)) {
			cleaned += raw[i];
		} else if (code === 0x0d) {
			// Normalize lone CR or CRLF later
			if (raw.charCodeAt(i + 1) !== 0x0a) cleaned += "\n";
		}
	}
	return cleaned.trim();
}

export function isFormulaCellText(value: string): boolean {
	if (!value) return false;
	return (
		FORMULA_LEADING_PATTERN.test(value) ||
		DANGEROUS_FORMULA_PREFIX_PATTERN.test(value)
	);
}

/**
 * Validates a media URL for dictionary import.
 * Only accepts `/sign-media/...` (no traversal) or valid `https://...` URLs.
 */
export function isAllowedImportMediaUrl(raw: string): boolean {
	const trimmed = raw.trim();
	if (!trimmed || trimmed.length > 2000) return false;
	if (SAFE_SIGN_MEDIA_PATTERN.test(trimmed)) return true;
	try {
		const parsed = new URL(trimmed);
		return (
			parsed.protocol === "https:" &&
			parsed.hostname.length > 0 &&
			!/[\s"'<>\\]/.test(trimmed)
		);
	} catch {
		return false;
	}
}

/**
 * Resolves a validated media URL into an absolute http(s) URL accepted by backend `adminCreateDictionarySchema`.
 */
export function resolveMediaUrlForApi(raw: string, origin: string): string {
	const trimmed = raw.trim();
	if (!trimmed) return "";
	if (trimmed.startsWith("/sign-media/")) {
		const base = origin.replace(/\/+$/, "");
		return `${base}${trimmed}`;
	}
	return trimmed;
}

/**
 * Checks ZIP magic bytes, End of Central Directory / Central Directory entries,
 * uncompressed size limit (20 MB), entry count limit, and rejects macros (.xlsm/vbaProject.bin).
 */
export function inspectXlsxZipSafety(
	bytes: Uint8Array,
): { ok: true; totalUncompressed: number; entryCount: number } | { ok: false; message: string } {
	if (bytes.byteLength < 22) {
		return { ok: false, message: "File Excel (.xlsx) bị hỏng hoặc không đầy đủ." };
	}
	if (
		bytes[0] !== 0x50 ||
		bytes[1] !== 0x4b ||
		bytes[2] !== 0x03 ||
		bytes[3] !== 0x04
	) {
		return {
			ok: false,
			message: "Chữ ký file không khớp định dạng .xlsx hợp lệ.",
		};
	}

	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

	// Locate End of Central Directory (EOCD) signature 0x06054b50 from the tail (max comment 65535 + 22 bytes).
	const minOffset = Math.max(0, bytes.byteLength - 65557);
	let eocdOffset = -1;
	for (let i = bytes.byteLength - 22; i >= minOffset; i--) {
		if (
			bytes[i] === 0x50 &&
			bytes[i + 1] === 0x4b &&
			bytes[i + 2] === 0x05 &&
			bytes[i + 3] === 0x06
		) {
			eocdOffset = i;
			break;
		}
	}
	if (eocdOffset < 0) {
		return { ok: false, message: "Cấu trúc file .xlsx không hợp lệ." };
	}

	const entryCount = view.getUint16(eocdOffset + 10, true);
	const cdSize = view.getUint32(eocdOffset + 12, true);
	const cdOffset = view.getUint32(eocdOffset + 16, true);

	if (entryCount === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
		return {
			ok: false,
			message: "Không hỗ trợ file ZIP64 hoặc file nén vượt giới hạn an toàn.",
		};
	}
	if (entryCount === 0 || entryCount > MAX_ZIP_ENTRIES) {
		return {
			ok: false,
			message: `File .xlsx có số lượng mục không hợp lệ (tối đa ${MAX_ZIP_ENTRIES}).`,
		};
	}
	if (cdOffset + cdSize > bytes.byteLength) {
		return { ok: false, message: "Cấu trúc thư mục nén trong file .xlsx bị lỗi." };
	}

	const decoder = new TextDecoder("utf-8", { fatal: false });
	let cursor = cdOffset;
	let totalUncompressed = 0;
	let hasWorkbook = false;
	let hasContentTypes = false;

	for (let idx = 0; idx < entryCount; idx++) {
		if (cursor + 46 > bytes.byteLength) {
			return { ok: false, message: "Cấu trúc file .xlsx không hợp lệ." };
		}
		const sig = view.getUint32(cursor, true);
		if (sig !== 0x02014b50) {
			return { ok: false, message: "Cấu trúc file .xlsx bị hỏng." };
		}
		const compressedSize = view.getUint32(cursor + 20, true);
		const uncompressedSize = view.getUint32(cursor + 24, true);
		const nameLen = view.getUint16(cursor + 28, true);
		const extraLen = view.getUint16(cursor + 30, true);
		const commentLen = view.getUint16(cursor + 32, true);

		if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff) {
			return {
				ok: false,
				message: "Không hỗ trợ file ZIP64 hoặc file nén vượt giới hạn an toàn.",
			};
		}
		const nameEnd = cursor + 46 + nameLen;
		if (nameEnd > bytes.byteLength) {
			return { ok: false, message: "Cấu trúc file .xlsx không hợp lệ." };
		}
		const name = decoder
			.decode(bytes.subarray(cursor + 46, nameEnd))
			.replace(/\\/g, "/");
		const lower = name.toLowerCase();

		if (
			lower.includes("..") ||
			lower.startsWith("/") ||
			lower.includes("vbaproject.bin") ||
			lower.endsWith(".bin") && lower.includes("vba")
		) {
			return {
				ok: false,
				message: "Không chấp nhận file Excel chứa macro hoặc đường dẫn không an toàn.",
			};
		}
		if (lower === "xl/workbook.xml") hasWorkbook = true;
		if (lower === "[content_types].xml") hasContentTypes = true;

		totalUncompressed += uncompressedSize;
		if (totalUncompressed > MAX_XLSX_UNCOMPRESSED_BYTES) {
			return {
				ok: false,
				message:
					"File .xlsx vượt giới hạn giải nén an toàn (20 MB). Vui lòng chia nhỏ file.",
			};
		}
		if (
			compressedSize > 0 &&
			uncompressedSize > 5 * 1024 * 1024 &&
			uncompressedSize / compressedSize > 100
		) {
			return {
				ok: false,
				message: "File .xlsx có tỷ lệ nén bất thường và đã bị chặn để bảo vệ trình duyệt.",
			};
		}

		cursor = nameEnd + extraLen + commentLen;
	}

	if (!hasWorkbook || !hasContentTypes) {
		return {
			ok: false,
			message: "File nén không phải bảng tính .xlsx hợp lệ.",
		};
	}

	return { ok: true, totalUncompressed, entryCount };
}

/**
 * Detects file type purely by byte signature (never trusts filename extension).
 */
export function detectImportFileKind(bytes: Uint8Array): DetectedFileKind {
	if (bytes.byteLength === 0) {
		return { kind: "error", message: "File rỗng. Vui lòng chọn file có dữ liệu." };
	}
	if (bytes.byteLength > MAX_IMPORT_FILE_BYTES) {
		return {
			kind: "error",
			message: "File vượt quá giới hạn 2 MB. Vui lòng chia nhỏ file.",
		};
	}

	// ZIP / OOXML (.xlsx) magic: PK\x03\x04
	if (
		bytes.byteLength >= 4 &&
		bytes[0] === 0x50 &&
		bytes[1] === 0x4b &&
		bytes[2] === 0x03 &&
		bytes[3] === 0x04
	) {
		const check = inspectXlsxZipSafety(bytes);
		if (!check.ok) return { kind: "error", message: check.message };
		return { kind: "xlsx" };
	}

	// Legacy OLE2 (.xls)
	if (
		bytes.byteLength >= 8 &&
		bytes[0] === 0xd0 &&
		bytes[1] === 0xcf &&
		bytes[2] === 0x11 &&
		bytes[3] === 0xe0 &&
		bytes[4] === 0xa1 &&
		bytes[5] === 0xb1 &&
		bytes[6] === 0x1a &&
		bytes[7] === 0xe1
	) {
		return {
			kind: "error",
			message:
				"Không hỗ trợ định dạng .xls cũ. Vui lòng lưu file sang .xlsx hoặc .csv (UTF-8).",
		};
	}

	// Reject common binary formats (PDF, PNG, JPEG, GIF, GZIP, RAR, 7z, PE/EXE, ELF, UTF-16 BOM)
	if (
		(bytes.byteLength >= 4 &&
			bytes[0] === 0x25 &&
			bytes[1] === 0x50 &&
			bytes[2] === 0x44 &&
			bytes[3] === 0x46) || // %PDF
		(bytes.byteLength >= 4 &&
			bytes[0] === 0x89 &&
			bytes[1] === 0x50 &&
			bytes[2] === 0x4e &&
			bytes[3] === 0x47) || // PNG
		(bytes.byteLength >= 3 &&
			bytes[0] === 0xff &&
			bytes[1] === 0xd8 &&
			bytes[2] === 0xff) || // JPEG
		(bytes.byteLength >= 3 &&
			bytes[0] === 0x47 &&
			bytes[1] === 0x49 &&
			bytes[2] === 0x46) || // GIF
		(bytes.byteLength >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) || // GZIP
		(bytes.byteLength >= 2 && bytes[0] === 0x4d && bytes[1] === 0x5a) || // MZ (EXE/DLL)
		(bytes.byteLength >= 4 &&
			bytes[0] === 0x7f &&
			bytes[1] === 0x45 &&
			bytes[2] === 0x4c &&
			bytes[3] === 0x46) || // ELF
		(bytes.byteLength >= 2 &&
			((bytes[0] === 0xff && bytes[1] === 0xfe) ||
				(bytes[0] === 0xfe && bytes[1] === 0xff))) // UTF-16 BOM
	) {
		return {
			kind: "error",
			message:
				"Định dạng file không hợp lệ. Chỉ chấp nhận file .xlsx hoặc .csv mã hóa UTF-8.",
		};
	}

	// Reject any NUL bytes (binary disguised as CSV)
	for (let i = 0; i < bytes.byteLength; i++) {
		if (bytes[i] === 0x00) {
			return {
				kind: "error",
				message:
					"File chứa dữ liệu nhị phân không hợp lệ. Chỉ chấp nhận file .xlsx hoặc .csv (UTF-8).",
			};
		}
	}

	// Validate strict UTF-8
	try {
		const hasBom =
			bytes.byteLength >= 3 &&
			bytes[0] === 0xef &&
			bytes[1] === 0xbb &&
			bytes[2] === 0xbf;
		const slice = hasBom ? bytes.subarray(3) : bytes;
		const text = new TextDecoder("utf-8", { fatal: true }).decode(slice);
		return { kind: "csv", text };
	} catch {
		return {
			kind: "error",
			message:
				"File CSV không đúng mã hóa UTF-8. Vui lòng lưu file dưới dạng CSV UTF-8.",
		};
	}
}

/**
 * RFC-4180 compliant CSV parser supporting UTF-8 BOM, CRLF/LF/CR, quoted commas,
 * escaped quotes (""), and multi-line quoted cells.
 */
export function parseCsvText(rawText: string): string[][] {
	const text = rawText.startsWith("\uFEFF") ? rawText.slice(1) : rawText;
	const rows: string[][] = [];
	let currentRow: string[] = [];
	let currentCell = "";
	let inQuotes = false;

	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		if (inQuotes) {
			if (ch === '"') {
				if (text[i + 1] === '"') {
					currentCell += '"';
					i++;
				} else {
					inQuotes = false;
				}
			} else {
				currentCell += ch;
			}
			continue;
		}

		if (ch === '"' && currentCell.length === 0) {
			inQuotes = true;
		} else if (ch === ",") {
			currentRow.push(currentCell);
			currentCell = "";
		} else if (ch === "\r") {
			if (text[i + 1] === "\n") i++;
			currentRow.push(currentCell);
			rows.push(currentRow);
			currentRow = [];
			currentCell = "";
		} else if (ch === "\n") {
			currentRow.push(currentCell);
			rows.push(currentRow);
			currentRow = [];
			currentCell = "";
		} else {
			currentCell += ch;
		}
	}

	if (currentCell.length > 0 || currentRow.length > 0) {
		currentRow.push(currentCell);
		rows.push(currentRow);
	}

	return rows;
}

const HEADER_ALIASES: Record<string, ImportFieldKey> = {
	// word
	tucumtu: "word",
	tu: "word",
	cumtu: "word",
	muctu: "word",
	word: "word",
	term: "word",
	// definition
	dinhnghia: "definition",
	nghia: "definition",
	mota: "definition",
	definition: "definition",
  meaningen: "meaningEn", nghiatienganh: "meaningEn",
  meaningensource: "meaningEnSource", nguonghiatienganh: "meaningEnSource",
  meaningenstatus: "meaningEnStatus", duyetnghiatienganh: "meaningEnStatus",
	// category
	danhmuc: "category",
	chude: "category",
	category: "category",
	categoryname: "category",
	// difficulty
	dokho: "difficulty",
	capdo: "difficulty",
	mucdo: "difficulty",
	difficulty: "difficulty",
	// videoUrl
	urlvideo: "videoUrl",
	urlvideokyhieu: "videoUrl",
	videourl: "videoUrl",
	video: "videoUrl",
	linkvideo: "videoUrl",
	// thumbnailUrl
	urlanh: "thumbnailUrl",
	urlanhminhhoa: "thumbnailUrl",
	thumbnailurl: "thumbnailUrl",
	thumbnail: "thumbnailUrl",
	anh: "thumbnailUrl",
	hinhanh: "thumbnailUrl",
	linkanh: "thumbnailUrl",
	// tags
	tukhoa: "tags",
	the: "tags",
	tags: "tags",
	tag: "tags",
	keywords: "tags",
	// usageExample
	vidu: "usageExample",
	vidusudung: "usageExample",
	cauvidu: "usageExample",
	usageexample: "usageExample",
	example: "usageExample",
	// status
	trangthai: "status",
	status: "status",
};

export function mapImportHeaders(
	headerRow: readonly unknown[],
): {
	columns: Partial<Record<ImportFieldKey, number>>;
	missingRequired: string[];
} {
	const columns: Partial<Record<ImportFieldKey, number>> = {};
	for (let i = 0; i < headerRow.length; i++) {
		const token = normalizeHeaderToken(cellToPlainString(headerRow[i]));
		if (!token) continue;
		const field = HEADER_ALIASES[token];
		if (field && columns[field] === undefined) {
			columns[field] = i;
		}
	}

	const missingRequired: string[] = [];
	if (columns.word === undefined) missingRequired.push("Từ/cụm từ");
	if (columns.definition === undefined) missingRequired.push("Định nghĩa");
	if (columns.category === undefined) missingRequired.push("Danh mục");
	if (columns.videoUrl === undefined) missingRequired.push("URL video");

	return { columns, missingRequired };
}

function resolveDifficulty(
	raw: string,
): "BEGINNER" | "INTERMEDIATE" | "ADVANCED" | null {
	const token = normalizeLookupText(raw);
	if (!token) return "BEGINNER";
	if (token === "beginner" || token === "co ban" || token === "de") {
		return "BEGINNER";
	}
	if (token === "intermediate" || token === "trung binh" || token === "vua") {
		return "INTERMEDIATE";
	}
	if (token === "advanced" || token === "nang cao" || token === "kho") {
		return "ADVANCED";
	}
	return null;
}

function resolveStatus(
	raw: string,
	canPublish: boolean,
): "DRAFT" | "PUBLISHED" | "ARCHIVED" | null {
	const token = normalizeLookupText(raw);
	if (!token) return canPublish ? "PUBLISHED" : "DRAFT";
	if (
		token === "published" ||
		token === "da xuat ban" ||
		token === "xuat ban"
	) {
		return "PUBLISHED";
	}
	if (
		token === "draft" ||
		token === "nhap" ||
		token === "ban nhap" ||
		token === "chua xuat ban"
	) {
		return "DRAFT";
	}
	if (token === "archived" || token === "luu tru") {
		return "ARCHIVED";
	}
	return null;
}

export function resolveCategoryByName(
	raw: string,
	categories: readonly ImportCategoryOption[],
): ImportCategoryOption | null {
	const trimmed = raw.trim();
	if (!trimmed) return null;
	const exactLower = trimmed.toLocaleLowerCase("vi-VN");
	const exactMatch = categories.find(
		(c) => c.name.trim().toLocaleLowerCase("vi-VN") === exactLower,
	);
	if (exactMatch) return exactMatch;

	const normalized = normalizeLookupText(trimmed);
	const fuzzyMatches = categories.filter(
		(c) => normalizeLookupText(c.name) === normalized,
	);
	return fuzzyMatches.length === 1 ? fuzzyMatches[0] : null;
}

export type ValidationContext = {
	categories: readonly ImportCategoryOption[];
	existingWords: ReadonlySet<string>;
	canPublish: boolean;
	origin: string;
};

export function validateSingleImportRow(
	fields: ImportRowFields,
	context: ValidationContext,
	duplicateInFileRowNumber?: number,
): {
	errors: Partial<Record<ImportFieldKey, string>>;
	payload: ImportRowPayload | null;
} {
	const errors: Partial<Record<ImportFieldKey, string>> = {};

	// Formula guard across every cell
	const fieldKeys: ImportFieldKey[] = [
		"word",
		"definition",
		"category",
		"difficulty",
		"videoUrl",
		"thumbnailUrl",
		"tags",
		"usageExample",
		"status",
    "meaningEn", "meaningEnSource", "meaningEnStatus",
	];
	for (const key of fieldKeys) {
		if (isFormulaCellText(fields[key] ?? "")) {
			errors[key] = "Ô chứa công thức không được phép (chỉ nhập văn bản thuần).";
		}
	}

	// word
	const word = fields.word.trim();
	if (!errors.word) {
		if (word.length === 0) {
			errors.word = "Thiếu từ/cụm từ.";
		} else if (word.length > 200) {
			errors.word = "Từ/cụm từ tối đa 200 ký tự.";
		} else if (context.existingWords.has(normalizeWordKey(word))) {
			errors.word = "Từ đã tồn tại trong danh sách từ điển đã tải.";
		} else if (duplicateInFileRowNumber !== undefined) {
			errors.word = `Trùng từ với dòng ${duplicateInFileRowNumber} trong file.`;
		}
	}

	// definition
	const definition = fields.definition.trim();
  const meaningText = fields.meaningEn?.trim();
  const meaningSource = fields.meaningEnSource?.trim().toUpperCase() || "IMPORT";
  const meaningStatus = fields.meaningEnStatus?.trim().toUpperCase() || "DRAFT";
  if (meaningText) {
    const error = validateMeaningText(meaningText);
    if (error) errors.meaningEn = error;
    if (!["AI_DRAFT", "EDITOR", "IMPORT"].includes(meaningSource)) errors.meaningEnSource = "Nguồn nghĩa tiếng Anh không hợp lệ.";
    if (!["DRAFT", "APPROVED"].includes(meaningStatus)) errors.meaningEnStatus = "Trạng thái nghĩa tiếng Anh không hợp lệ.";
  }
	if (!errors.definition) {
		if (definition.length < 5) {
			errors.definition = "Định nghĩa cần ít nhất 5 ký tự.";
		} else if (definition.length > 2000) {
			errors.definition = "Định nghĩa tối đa 2000 ký tự.";
		}
	}

	// category
	const matchedCategory = !errors.category
		? resolveCategoryByName(fields.category, context.categories)
		: null;
	if (!errors.category) {
		if (!fields.category.trim()) {
			errors.category = "Thiếu danh mục.";
		} else if (!matchedCategory) {
			errors.category = "Danh mục không tồn tại trong hệ thống.";
		}
	}

	// difficulty
	const difficulty = !errors.difficulty
		? resolveDifficulty(fields.difficulty)
		: null;
	if (!errors.difficulty && !difficulty) {
		errors.difficulty = "Độ khó không hợp lệ (Cơ bản, Trung bình, Nâng cao).";
	}

	// videoUrl
	const videoUrl = fields.videoUrl.trim();
	if (!errors.videoUrl) {
		if (!videoUrl) {
			errors.videoUrl = "Thiếu URL video.";
		} else if (!isAllowedImportMediaUrl(videoUrl)) {
			errors.videoUrl = "URL video phải bắt đầu bằng /sign-media/ hoặc https:// hợp lệ.";
		}
	}

	// thumbnailUrl
	const thumbnailUrl = fields.thumbnailUrl.trim();
	if (!errors.thumbnailUrl && thumbnailUrl) {
		if (!isAllowedImportMediaUrl(thumbnailUrl)) {
			errors.thumbnailUrl =
				"URL ảnh phải bắt đầu bằng /sign-media/ hoặc https:// hợp lệ.";
		}
	}

	// tags
	const rawTags = fields.tags.trim();
	const parsedTags = rawTags
		? rawTags
				.split(/[,;]/)
				.map((t) => t.trim())
				.filter((t) => t.length > 0)
		: [];
	if (!errors.tags) {
		if (parsedTags.length > 20) {
			errors.tags = "Tối đa 20 từ khóa.";
		} else if (parsedTags.some((t) => t.length > 50)) {
			errors.tags = "Mỗi từ khóa tối đa 50 ký tự.";
		}
	}

	// usageExample
	const usageExample = fields.usageExample.trim();
	if (!errors.usageExample && usageExample.length > 1000) {
		errors.usageExample = "Ví dụ tối đa 1000 ký tự.";
	}

	// status
	const status = !errors.status
		? resolveStatus(fields.status, context.canPublish)
		: null;
	if (!errors.status) {
		if (!status) {
			errors.status =
				"Trạng thái không hợp lệ (Đã xuất bản, Chưa xuất bản, Lưu trữ).";
		} else if (status === "PUBLISHED" && !context.canPublish) {
			errors.status =
				"Tài khoản không có quyền xuất bản (hãy chọn Chưa xuất bản hoặc Lưu trữ).";
		}
	}

	if (
		Object.keys(errors).length > 0 ||
		!matchedCategory ||
		!difficulty ||
		!status
	) {
		return { errors, payload: null };
	}

	return {
		errors,
		payload: {
			word,
			definition,
      ...(meaningText ? {meaningEn: {text: meaningText, source: meaningSource as MeaningEnInput["source"], status: meaningStatus as MeaningEnInput["status"]}} : {}),
			categoryId: matchedCategory.id,
			difficulty,
			videoUrl: resolveMediaUrlForApi(videoUrl, context.origin),
			thumbnailUrl: thumbnailUrl
				? resolveMediaUrlForApi(thumbnailUrl, context.origin)
				: "",
			tags: parsedTags,
			usageExample,
			status,
		},
	};
}

/**
 * Re-validates all rows (tracking intra-file duplicates among non-skipped/non-imported rows).
 */
export function revalidateImportRows(
	rows: readonly ValidatedImportRow[],
	context: ValidationContext,
): ValidatedImportRow[] {
	const seenWords = new Map<string, number>();
	return rows.map((row) => {
		if (row.status === "imported") {
			const key = normalizeWordKey(row.fields.word);
			if (key && !seenWords.has(key)) seenWords.set(key, row.rowNumber);
			return row;
		}
		if (row.status === "skipped") {
			return row;
		}
		const wordKey = normalizeWordKey(row.fields.word);
		const dupRow = wordKey ? seenWords.get(wordKey) : undefined;
		if (wordKey && dupRow === undefined) {
			seenWords.set(wordKey, row.rowNumber);
		}
		const result = validateSingleImportRow(row.fields, context, dupRow);
		const isValid = Object.keys(result.errors).length === 0 && result.payload !== null;
		return {
			...row,
			errors: result.errors,
			payload: result.payload,
			status: row.status === "failed" && isValid ? "failed" : isValid ? "valid" : "invalid",
		};
	});
}

export type ParseMatrixResult =
	| { ok: true; rows: ValidatedImportRow[] }
	| { ok: false; message: string };

export function parseAndValidateMatrix(
	matrix: readonly (readonly unknown[])[],
	context: ValidationContext,
): ParseMatrixResult {
	// Skip leading completely empty rows before header
	let headerIndex = -1;
	for (let i = 0; i < matrix.length; i++) {
		const hasContent = matrix[i].some((cell) => cellToPlainString(cell).length > 0);
		if (hasContent) {
			headerIndex = i;
			break;
		}
	}
	if (headerIndex < 0) {
		return { ok: false, message: "File không có dữ liệu." };
	}

	const { columns, missingRequired } = mapImportHeaders(matrix[headerIndex]);
	if (missingRequired.length > 0) {
		return {
			ok: false,
			message: `Thiếu cột bắt buộc trong dòng tiêu đề: ${missingRequired.join(", ")}. Hãy tải file mẫu để đúng cấu trúc.`,
		};
	}

	const rawRows: ValidatedImportRow[] = [];
	const readCell = (row: readonly unknown[], key: ImportFieldKey): string => {
		const idx = columns[key];
		if (idx === undefined || idx >= row.length) return "";
		return cellToPlainString(row[idx]);
	};

	for (let i = headerIndex + 1; i < matrix.length; i++) {
		const row = matrix[i];
		const isEmpty = row.every((cell) => cellToPlainString(cell).length === 0);
		if (isEmpty) continue;

		if (rawRows.length >= MAX_IMPORT_ROWS) {
			return {
				ok: false,
				message: `File vượt quá giới hạn ${MAX_IMPORT_ROWS} dòng dữ liệu. Vui lòng chia nhỏ file.`,
			};
		}

		const fields: ImportRowFields = {
			word: readCell(row, "word"),
			definition: readCell(row, "definition"),
      meaningEn: readCell(row, "meaningEn"), meaningEnSource: readCell(row, "meaningEnSource"), meaningEnStatus: readCell(row, "meaningEnStatus"),
			category: readCell(row, "category"),
			difficulty: readCell(row, "difficulty"),
			videoUrl: readCell(row, "videoUrl"),
			thumbnailUrl: readCell(row, "thumbnailUrl"),
			tags: readCell(row, "tags"),
			usageExample: readCell(row, "usageExample"),
			status: readCell(row, "status"),
		};

		rawRows.push({
			rowId: `row-${i + 1}`,
			rowNumber: i + 1,
			fields,
			errors: {},
			payload: null,
			status: "valid",
		});
	}

	if (rawRows.length === 0) {
		return {
			ok: false,
			message: "Không tìm thấy dòng dữ liệu nào bên dưới dòng tiêu đề.",
		};
	}

	return {
		ok: true,
		rows: revalidateImportRows(rawRows, context),
	};
}

/**
 * Neutralizes CSV/Excel formula injection (=, +, -, @, tab, CR) and quotes per RFC 4180.
 */
export function escapeCsvCellSafe(raw: string): string {
	const value = raw ?? "";
	const neutralized = CSV_INJECTION_PREFIX_PATTERN.test(value)
		? `'${value}`
		: value;
	if (/[",\r\n]/.test(neutralized)) {
		return `"${neutralized.replace(/"/g, '""')}"`;
	}
	return neutralized;
}

export function buildErrorReportCsv(rows: readonly ValidatedImportRow[]): string {
	const headers = [...IMPORT_TEMPLATE_HEADERS, "Lý do lỗi"];
	const lines = [headers.map((h) => escapeCsvCellSafe(h)).join(",")];
	for (const row of rows) {
		const reasonParts: string[] = [];
		if (row.serverError) reasonParts.push(row.serverError);
		for (const msg of Object.values(row.errors)) {
			if (msg) reasonParts.push(msg);
		}
		const values = [
			row.fields.word,
			row.fields.definition,
			row.fields.category,
			row.fields.difficulty,
			row.fields.videoUrl,
			row.fields.thumbnailUrl,
			row.fields.tags,
			row.fields.usageExample,
			row.fields.status,
      row.fields.meaningEn ?? "", row.fields.meaningEnSource ?? "", row.fields.meaningEnStatus ?? "",
			reasonParts.join("; "),
		];
		lines.push(values.map((v) => escapeCsvCellSafe(v)).join(","));
	}
	return `\uFEFF${lines.join("\r\n")}\r\n`;
}
