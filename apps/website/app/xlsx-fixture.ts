// Test-only: builds a tiny valid .xlsx so the import safety checks have a real fixture.
// ==================== Minimal Zero-Dep OOXML (.xlsx) Builder ====================
// Builds a standards-compliant uncompressed (STORE) ZIP archive containing
// valid OOXML worksheet XML with inline strings, no macros and no formulas.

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

function escapeXml(text: string): string {
	return text
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&apos;");
}

function colLetter(index: number): string {
	let n = index;
	let out = "";
	while (n >= 0) {
		out = String.fromCharCode((n % 26) + 65) + out;
		n = Math.floor(n / 26) - 1;
	}
	return out;
}

function buildZipStore(entries: ReadonlyArray<{ name: string; content: string }>): Uint8Array {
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

export function buildImportTemplateXlsx(rows: string[][]): Uint8Array {
	const sheetRowsXml = rows
		.map((row, rowIdx) => {
			const r = rowIdx + 1;
			const cells = row
				.map((val, colIdx) => {
					const ref = `${colLetter(colIdx)}${r}`;
					return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(val)}</t></is></c>`;
				})
				.join("");
			return `<row r="${r}">${cells}</row>`;
		})
		.join("");

	const contentTypes =
		'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
		'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
		'<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
		'<Default Extension="xml" ContentType="application/xml"/>' +
		'<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
		'<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
		"</Types>";

	const rootRels =
		'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
		'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
		'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
		"</Relationships>";

	const workbook =
		'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
		'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
		'<sheets><sheet name="TuDien" sheetId="1" r:id="rId1"/></sheets>' +
		"</workbook>";

	const workbookRels =
		'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
		'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
		'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
		"</Relationships>";

	const sheet1 =
		'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
		'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
		`<sheetData>${sheetRowsXml}</sheetData>` +
		"</worksheet>";

	return buildZipStore([
		{ name: "[Content_Types].xml", content: contentTypes },
		{ name: "_rels/.rels", content: rootRels },
		{ name: "xl/workbook.xml", content: workbook },
		{ name: "xl/_rels/workbook.xml.rels", content: workbookRels },
		{ name: "xl/worksheets/sheet1.xml", content: sheet1 },
	]);
}
