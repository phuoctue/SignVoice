/**
 * Writes the .xlsx import template (uncompressed ZIP + OOXML) in the browser.
 * Loaded only when the download button is pressed.
 */
import {
	cellToPlainString,
	DICTIONARY_DIFFICULTIES,
	dictionaryStatusesFor,
	IMPORT_TEMPLATE_HEADERS,
	MAX_IMPORT_ROWS,
} from "./dictionary-import-data.ts";
import { adminStatusLabels } from "./quan-tri-data.ts";

export const XLSX_MIME_TYPE =
	"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const LIST_SHEET_NAME = "Danh sách";
const LIST_FIRST_ROW = 3;

const CRC32_TABLE = (() => {
	const table = new Uint32Array(256);
	for (let n = 0; n < 256; n++) {
		let c = n;
		for (let k = 0; k < 8; k++) {
			c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		}
		table[n] = c >>> 0;
	}
	return table;
})();

function crc32(data: Uint8Array): number {
	let crc = 0xffffffff;
	for (let i = 0; i < data.length; i++) {
		crc = CRC32_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
	}
	return (crc ^ 0xffffffff) >>> 0;
}

/** Drops control characters and code points XML 1.0 forbids. */
function escapeXml(text: string): string {
	return cellToPlainString(text)
		.replace(/[\uFFFE\uFFFF]/g, "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&apos;");
}

function buildZipStore(
	entries: ReadonlyArray<{ name: string; content: string }>,
): Uint8Array<ArrayBuffer> {
	const encoder = new TextEncoder();
	const encodedEntries = entries.map((entry) => {
		const nameBytes = encoder.encode(entry.name);
		const dataBytes = encoder.encode(entry.content);
		return {
			nameBytes,
			dataBytes,
			crc: crc32(dataBytes),
		};
	});

	let totalLocal = 0;
	let totalCentral = 0;
	for (const item of encodedEntries) {
		totalLocal += 30 + item.nameBytes.length + item.dataBytes.length;
		totalCentral += 46 + item.nameBytes.length;
	}

	const output = new Uint8Array(totalLocal + totalCentral + 22);
	const view = new DataView(output.buffer);
	const offsets: number[] = [];
	let offset = 0;

	// Local File Headers + File Data
	for (const item of encodedEntries) {
		offsets.push(offset);
		view.setUint32(offset, 0x04034b50, true); // Local file header signature
		view.setUint16(offset + 4, 20, true); // Version needed: 2.0
		view.setUint16(offset + 6, 0x0800, true); // UTF-8 filename flag
		view.setUint16(offset + 8, 0, true); // Compression: STORE (0)
		view.setUint16(offset + 10, 0, true); // Mod time
		view.setUint16(offset + 12, 0x5421, true); // Mod date
		view.setUint32(offset + 14, item.crc, true);
		view.setUint32(offset + 18, item.dataBytes.length, true);
		view.setUint32(offset + 22, item.dataBytes.length, true);
		view.setUint16(offset + 26, item.nameBytes.length, true);
		view.setUint16(offset + 28, 0, true);
		offset += 30;
		output.set(item.nameBytes, offset);
		offset += item.nameBytes.length;
		output.set(item.dataBytes, offset);
		offset += item.dataBytes.length;
	}

	const cdStart = offset;
	for (let i = 0; i < encodedEntries.length; i++) {
		const item = encodedEntries[i];
		view.setUint32(offset, 0x02014b50, true); // Central directory signature
		view.setUint16(offset + 4, 20, true); // Version made by
		view.setUint16(offset + 6, 20, true); // Version needed
		view.setUint16(offset + 8, 0x0800, true); // UTF-8 flag
		view.setUint16(offset + 10, 0, true); // Compression: STORE
		view.setUint16(offset + 12, 0, true);
		view.setUint16(offset + 14, 0x5421, true);
		view.setUint32(offset + 16, item.crc, true);
		view.setUint32(offset + 20, item.dataBytes.length, true);
		view.setUint32(offset + 24, item.dataBytes.length, true);
		view.setUint16(offset + 28, item.nameBytes.length, true);
		view.setUint16(offset + 30, 0, true);
		view.setUint16(offset + 32, 0, true);
		view.setUint16(offset + 34, 0, true);
		view.setUint16(offset + 36, 0, true);
		view.setUint32(offset + 38, 0, true);
		view.setUint32(offset + 42, offsets[i], true);
		offset += 46;
		output.set(item.nameBytes, offset);
		offset += item.nameBytes.length;
	}

	const cdSize = offset - cdStart;
	view.setUint32(offset, 0x06054b50, true); // EOCD signature
	view.setUint16(offset + 4, 0, true);
	view.setUint16(offset + 6, 0, true);
	view.setUint16(offset + 8, encodedEntries.length, true);
	view.setUint16(offset + 10, encodedEntries.length, true);
	view.setUint32(offset + 12, cdSize, true);
	view.setUint32(offset + 16, cdStart, true);
	view.setUint16(offset + 20, 0, true);

	return output;
}

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const MAIN_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL_NS =
	"http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE_NS = "http://schemas.openxmlformats.org/package/2006";
const SHEET_TYPE =
	"application/vnd.openxmlformats-officedocument.spreadsheetml";

function columnLetter(index: number): string {
	return String.fromCharCode(65 + index);
}

/** Inline strings only, so a value starting with = + - @ is never a formula. */
function sheetDataXml(rows: readonly (readonly string[])[]): string {
	const rowsXml = rows.map((row, rowIndex) => {
		const cells = row.map((value, colIndex) =>
			value
				? `<c r="${columnLetter(colIndex)}${rowIndex + 1}" s="1" t="inlineStr"><is><t>${escapeXml(value)}</t></is></c>`
				: "",
		);
		return `<row r="${rowIndex + 1}">${cells.join("")}</row>`;
	});
	return `<sheetData>${rowsXml.join("")}</sheetData>`;
}

function worksheetXml(cols: string, sheetData: string, rest = ""): string {
	return `${XML_HEAD}<worksheet xmlns="${MAIN_NS}"><cols>${cols}</cols>${sheetData}${rest}</worksheet>`;
}

/** `categoryNames` must not be empty. */
export function buildImportTemplateXlsx({
	categoryNames,
	canPublish,
}: {
	categoryNames: readonly string[];
	canPublish: boolean;
}): Uint8Array<ArrayBuffer> {
	const categories = [
		...new Set(categoryNames.map((name) => cellToPlainString(name))),
	];
	const label = (value: string) => adminStatusLabels[value] ?? value;
	const lists = [
		{ header: "Danh mục", values: categories },
		{ header: "Độ khó", values: DICTIONARY_DIFFICULTIES.map(label) },
		{
			header: "Trạng thái",
			values: dictionaryStatusesFor(canPublish).map(label),
		},
	] as const;

	const inputRows = [
		[
			...IMPORT_TEMPLATE_HEADERS,
			"",
			"Hướng dẫn: bấm vào ô Danh mục, Độ khó, Trạng thái rồi chọn giá trị trong danh sách. Danh sách lấy từ web lúc tải file; nếu danh mục trên web thay đổi, hãy tải lại file mẫu. Xóa 2 dòng mẫu trước khi nhập.",
		],
		// Examples stay unpublished so a forgotten row never goes public.
		[
			"Từ mẫu 1 (xóa dòng này)",
			"Lời chào lịch sự khi gặp mặt người khác.",
			categories[0],
			label("BEGINNER"),
			"/sign-media/xin-chao.mp4",
			"/sign-media/xin-chao.jpg",
			"chào hỏi, giao tiếp",
			"Xin chào, rất vui được gặp bạn.",
			label("DRAFT"),
		],
		[
			"Từ mẫu 2 (xóa dòng này)",
			"Biểu thị lòng biết ơn sau khi nhận được sự giúp đỡ.",
			categories[1] ?? categories[0],
			label("INTERMEDIATE"),
			"https://example.com/sign-media/cam-on.mp4",
			"",
			"lịch sự, giao tiếp",
			"Cảm ơn bạn rất nhiều.",
			label("DRAFT"),
		],
	];

	const listRows: string[][] = [
		["Không sửa sheet này: đây là nguồn cho các ô chọn ở sheet Nhập từ điển."],
		lists.map((list) => list.header),
	];
	const longestList = Math.max(...lists.map((list) => list.values.length));
	for (let i = 0; i < longestList; i++) {
		listRows.push(lists.map((list) => list.values[i] ?? ""));
	}

	const validations = lists.map((list, listIndex) => {
		const target = columnLetter(IMPORT_TEMPLATE_HEADERS.indexOf(list.header));
		const source = columnLetter(listIndex);
		const lastRow = LIST_FIRST_ROW + list.values.length - 1;
		return (
			`<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" errorTitle="Giá trị không hợp lệ" error="Hãy chọn một giá trị trong danh sách ${list.header}." promptTitle="${list.header}" prompt="Chọn một giá trị trong danh sách." sqref="${target}2:${target}${MAX_IMPORT_ROWS + 1}">` +
			`<formula1>'${LIST_SHEET_NAME}'!$${source}$${LIST_FIRST_ROW}:$${source}$${lastRow}</formula1></dataValidation>`
		);
	});

	const dataColumns = IMPORT_TEMPLATE_HEADERS.length;
	const guideColumn = dataColumns + 2;
	const inputSheet = worksheetXml(
		`<col min="1" max="${dataColumns}" width="24" style="1" customWidth="1"/><col min="${guideColumn}" max="${guideColumn}" width="60" customWidth="1"/>`,
		sheetDataXml(inputRows),
		`<dataValidations count="${validations.length}">${validations.join("")}</dataValidations>`,
	);
	const listSheet = worksheetXml(
		'<col min="1" max="3" width="28" style="1" customWidth="1"/>',
		sheetDataXml(listRows),
	);

	return buildZipStore([
		{
			name: "[Content_Types].xml",
			content:
				`${XML_HEAD}<Types xmlns="${PACKAGE_NS}/content-types">` +
				'<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
				'<Default Extension="xml" ContentType="application/xml"/>' +
				`<Override PartName="/xl/workbook.xml" ContentType="${SHEET_TYPE}.sheet.main+xml"/>` +
				`<Override PartName="/xl/styles.xml" ContentType="${SHEET_TYPE}.styles+xml"/>` +
				`<Override PartName="/xl/worksheets/sheet1.xml" ContentType="${SHEET_TYPE}.worksheet+xml"/>` +
				`<Override PartName="/xl/worksheets/sheet2.xml" ContentType="${SHEET_TYPE}.worksheet+xml"/>` +
				"</Types>",
		},
		{
			name: "_rels/.rels",
			content:
				`${XML_HEAD}<Relationships xmlns="${PACKAGE_NS}/relationships">` +
				`<Relationship Id="rId1" Type="${REL_NS}/officeDocument" Target="xl/workbook.xml"/>` +
				"</Relationships>",
		},
		{
			name: "xl/workbook.xml",
			content:
				`${XML_HEAD}<workbook xmlns="${MAIN_NS}" xmlns:r="${REL_NS}"><sheets>` +
				'<sheet name="Nhập từ điển" sheetId="1" r:id="rId1"/>' +
				`<sheet name="${LIST_SHEET_NAME}" sheetId="2" state="hidden" r:id="rId2"/>` +
				"</sheets></workbook>",
		},
		{
			name: "xl/_rels/workbook.xml.rels",
			content:
				`${XML_HEAD}<Relationships xmlns="${PACKAGE_NS}/relationships">` +
				`<Relationship Id="rId1" Type="${REL_NS}/worksheet" Target="worksheets/sheet1.xml"/>` +
				`<Relationship Id="rId2" Type="${REL_NS}/worksheet" Target="worksheets/sheet2.xml"/>` +
				`<Relationship Id="rId3" Type="${REL_NS}/styles" Target="styles.xml"/>` +
				"</Relationships>",
		},
		{
			// Style 1 = Text (numFmt 49) + wrap, so values typed later also stay text.
			name: "xl/styles.xml",
			content:
				`${XML_HEAD}<styleSheet xmlns="${MAIN_NS}">` +
				'<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>' +
				'<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
				'<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
				'<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
				'<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
				'<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs>' +
				"</styleSheet>",
		},
		{ name: "xl/worksheets/sheet1.xml", content: inputSheet },
		{ name: "xl/worksheets/sheet2.xml", content: listSheet },
	]);
}
