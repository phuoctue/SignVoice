import assert from "node:assert/strict";
import { test } from "node:test";
import { crc32 } from "node:zlib";
import { readSheet } from "read-excel-file/node";
import {
	buildErrorReportCsv,
	cellToPlainString,
	detectImportFileKind,
	dictionaryStatusesFor,
	escapeCsvCellSafe,
	inspectXlsxZipSafety,
	isAllowedImportMediaUrl,
	isFormulaCellText,
	MAX_IMPORT_FILE_BYTES,
	MAX_IMPORT_ROWS,
	parseAndValidateMatrix,
	parseCsvText,
	resolveMediaUrlForApi,
	type ValidationContext,
} from "./(app)/app/quan-tri/dictionary-import-data.ts";
import { buildImportTemplateXlsx } from "./(app)/app/quan-tri/dictionary-import-xlsx.ts";

const sampleContext: ValidationContext = {
	categories: [
		{ id: "51a110ca1d1c700000000021", name: "Từ điển ký hiệu" },
		{ id: "51a110ca1d1c700000000022", name: "Đời sống" },
	],
	existingWords: new Set(["đông lạnh"]),
	canPublish: true,
	origin: "https://signvoice.example",
};

test("imports and exports optional English meaning columns with safe defaults and validation", () => {
  const headers = ["word", "definition", "category", "videoUrl", "meaningEn", "meaningEnSource", "meaningEnStatus"];
  const parsed = parseAndValidateMatrix([headers, ["Chào", "Lời chào hỏi.", "Đời sống", "/sign-media/chao.mp4", "Hello", "", ""]], sampleContext);
  assert.ok(parsed.ok);
  assert.deepEqual(parsed.rows[0].payload?.meaningEn, {text: "Hello", source: "IMPORT", status: "DRAFT"});
  const roundTrip = parseAndValidateMatrix(parseCsvText(buildErrorReportCsv(parsed.rows)), sampleContext);
  assert.ok(roundTrip.ok);
  assert.deepEqual(roundTrip.rows[0].payload?.meaningEn, {text: "Hello", source: "IMPORT", status: "DRAFT"});
  for (const text of ["<b>Hello</b>", "x".repeat(301), "=SUM(A1)"]) {
    const bad = parseAndValidateMatrix([headers, ["Chào", "Lời chào hỏi.", "Đời sống", "/sign-media/chao.mp4", text, "IMPORT", "DRAFT"]], sampleContext);
    assert.ok(bad.ok);
    assert.equal(bad.rows[0].payload, null);
  }
});

async function readTemplate(bytes: Uint8Array, sheet = 1) {
	const rows = await readSheet(Buffer.from(bytes), sheet, { trim: true });
	return rows.map((row) => row.map((c) => cellToPlainString(c)));
}

/** Entries of an uncompressed ZIP, checking each CRC against the zlib one. */
function readStoredEntries(bytes: Uint8Array): Map<string, string> {
	const buffer = Buffer.from(bytes);
	const entries = new Map<string, string>();
	let offset = 0;
	while (buffer.readUInt32LE(offset) === 0x04034b50) {
		const size = buffer.readUInt32LE(offset + 22);
		const nameEnd = offset + 30 + buffer.readUInt16LE(offset + 26);
		const data = buffer.subarray(nameEnd, nameEnd + size);
		assert.equal(buffer.readUInt32LE(offset + 14), crc32(data));
		entries.set(
			buffer.toString("utf8", offset + 30, nameEnd),
			data.toString("utf8"),
		);
		offset = nameEnd + size;
	}
	return entries;
}

test("parses CSV with UTF-8 BOM, CRLF, quoted commas, escaped quotes, and empty rows", () => {
	const csv =
		"\uFEFFTừ/cụm từ,Định nghĩa,Danh mục,Độ khó,URL video,URL ảnh,Từ khóa,Ví dụ,Trạng thái\r\n" +
		"\r\n" +
		'"xin chào, bạn","Lời chào ""thân thiện"", dùng khi gặp mặt.",Từ điển ký hiệu,Cơ bản,/sign-media/xin-chao.mp4,,chào hỏi,"Xin chào, bạn khỏe không?",Đã xuất bản\r\n' +
		"   ,   ,   ,   ,   ,   ,   ,   ,   \r\n" +
		"cảm ơn,Biểu thị lòng biết ơn sau khi được giúp đỡ.,Đời sống,Trung bình,https://cdn.signvoice.vn/cam-on.mp4,https://cdn.signvoice.vn/cam-on.jpg,\"lịch sự, cảm ơn\",Cảm ơn bạn nhiều.,Chưa xuất bản\r\n";

	const matrix = parseCsvText(csv);
	const parsed = parseAndValidateMatrix(matrix, sampleContext);
	assert.equal(parsed.ok, true);
	if (!parsed.ok) return;

	assert.equal(parsed.rows.length, 2);
	assert.equal(parsed.rows[0].status, "valid");
	assert.equal(parsed.rows[0].fields.word, "xin chào, bạn");
	assert.equal(
		parsed.rows[0].fields.definition,
		'Lời chào "thân thiện", dùng khi gặp mặt.',
	);
	assert.equal(
		parsed.rows[0].payload?.videoUrl,
		"https://signvoice.example/sign-media/xin-chao.mp4",
	);
	assert.equal(parsed.rows[0].payload?.difficulty, "BEGINNER");
	assert.equal(parsed.rows[0].payload?.status, "PUBLISHED");

	assert.equal(parsed.rows[1].status, "valid");
	assert.equal(parsed.rows[1].payload?.categoryId, "51a110ca1d1c700000000022");
	assert.equal(parsed.rows[1].payload?.difficulty, "INTERMEDIATE");
	assert.equal(parsed.rows[1].payload?.status, "DRAFT");
	assert.deepEqual(parsed.rows[1].payload?.tags, ["lịch sự", "cảm ơn"]);
});

test("accepts unaccented and mixed-case Vietnamese headers", () => {
	const csv =
		"Tu/cum tu,DINH NGHIA,danh muc,DO KHO,url video,URL ANH,tu khoa,vi du,trang thai\n" +
		"tạm biệt,Lời chào khi chia tay.,Doi song,nang cao,/sign-media/tam-biet.mp4,,,Tạm biệt nhé!,luu tru\n";

	const parsed = parseAndValidateMatrix(parseCsvText(csv), sampleContext);
	assert.equal(parsed.ok, true);
	if (!parsed.ok) return;

	assert.equal(parsed.rows.length, 1);
	assert.equal(parsed.rows[0].status, "valid");
	assert.equal(parsed.rows[0].payload?.categoryId, "51a110ca1d1c700000000022");
	assert.equal(parsed.rows[0].payload?.difficulty, "ADVANCED");
	assert.equal(parsed.rows[0].payload?.status, "ARCHIVED");
});

test("flags validation errors, duplicates, formula cells, bad URLs, and missing publish permission", () => {
	const csv =
		"Từ/cụm từ,Định nghĩa,Danh mục,Độ khó,URL video,URL ảnh,Từ khóa,Ví dụ,Trạng thái\n" +
		",Thiếu từ nhưng có nghĩa dài.,Từ điển ký hiệu,Cơ bản,/sign-media/a.mp4,,,,\n" +
		"đông lạnh,Từ đã có sẵn trong danh sách đã tải.,Từ điển ký hiệu,Cơ bản,/sign-media/b.mp4,,,,\n" +
		"từ mới,Ngắn,Danh mục ảo,Siêu khó,http://insecure.example/v.mp4,javascript:alert(1),,,Sai trạng thái\n" +
		"=SUM(A1:A2),Định nghĩa có công thức hợp lệ.,Từ điển ký hiệu,Cơ bản,/sign-media/c.mp4,,,,\n" +
		"từ trùng,Định nghĩa dòng đầu tiên.,Từ điển ký hiệu,Cơ bản,/sign-media/d1.mp4,,,,\n" +
		"Từ Trùng,Định nghĩa dòng thứ hai bị trùng trong file.,Từ điển ký hiệu,Cơ bản,/sign-media/d2.mp4,,,,\n";

	const parsed = parseAndValidateMatrix(parseCsvText(csv), {
		...sampleContext,
		canPublish: false,
	});
	assert.equal(parsed.ok, true);
	if (!parsed.ok) return;

	assert.equal(parsed.rows[0].status, "invalid");
	assert.ok(parsed.rows[0].errors.word);

	assert.equal(parsed.rows[1].status, "invalid");
	assert.match(parsed.rows[1].errors.word ?? "", /tồn tại/);

	assert.equal(parsed.rows[2].status, "invalid");
	assert.ok(parsed.rows[2].errors.definition);
	assert.ok(parsed.rows[2].errors.category);
	assert.ok(parsed.rows[2].errors.difficulty);
	assert.ok(parsed.rows[2].errors.videoUrl);
	assert.ok(parsed.rows[2].errors.thumbnailUrl);
	assert.ok(parsed.rows[2].errors.status);

	assert.equal(parsed.rows[3].status, "invalid");
	assert.match(parsed.rows[3].errors.word ?? "", /công thức/i);
	assert.equal(isFormulaCellText("=HYPERLINK(\"https://evil\",\"x\")"), true);
	assert.equal(isFormulaCellText("+cmd|'/C calc'!A0"), true);
	assert.equal(isFormulaCellText("@SUM(1,2)"), true);
	assert.equal(isFormulaCellText("xin chào"), false);

	// First occurrence valid (defaults to DRAFT when canPublish=false), second duplicate in file invalid
	assert.equal(parsed.rows[4].status, "valid");
	assert.equal(parsed.rows[4].payload?.status, "DRAFT");
	assert.equal(parsed.rows[5].status, "invalid");
	assert.match(parsed.rows[5].errors.word ?? "", /Trùng từ/);

	// Explicit PUBLISHED when canPublish=false must fail validation
	const noPub = parseAndValidateMatrix(
		parseCsvText(
			"Từ/cụm từ,Định nghĩa,Danh mục,URL video,Trạng thái\n" +
				"chào buổi sáng,Lời chào vào buổi sáng.,Từ điển ký hiệu,/sign-media/s.mp4,Đã xuất bản\n",
		),
		{ ...sampleContext, canPublish: false },
	);
	assert.equal(noPub.ok, true);
	if (noPub.ok) {
		assert.equal(noPub.rows[0].status, "invalid");
		assert.match(noPub.rows[0].errors.status ?? "", /quyền xuất bản/i);
	}
});

test("validates media URLs and prevents CSV injection in exported error reports", () => {
	assert.equal(isAllowedImportMediaUrl("/sign-media/xin-chao.mp4"), true);
	assert.equal(isAllowedImportMediaUrl("https://cdn.example.com/a.mp4"), true);
	assert.equal(isAllowedImportMediaUrl("http://cdn.example.com/a.mp4"), false);
	assert.equal(isAllowedImportMediaUrl("/sign-media/../secret.mp4"), false);
	assert.equal(isAllowedImportMediaUrl("/other/video.mp4"), false);
	assert.equal(isAllowedImportMediaUrl("javascript:alert(1)"), false);
	assert.equal(
		resolveMediaUrlForApi("/sign-media/a.mp4", "https://app.signvoice.vn/"),
		"https://app.signvoice.vn/sign-media/a.mp4",
	);

	assert.equal(escapeCsvCellSafe("=SUM(1,2)"), "\"'=SUM(1,2)\"");
	assert.equal(escapeCsvCellSafe("=SUM(A1:A2)"), "'=SUM(A1:A2)");
	assert.equal(escapeCsvCellSafe("+1+1"), "'+1+1");
	assert.equal(escapeCsvCellSafe("-2+3"), "'-2+3");
	assert.equal(escapeCsvCellSafe("@SUM(A1)"), "'@SUM(A1)");
	assert.equal(escapeCsvCellSafe("\t=1+1"), "'\t=1+1");
	assert.equal(escapeCsvCellSafe("=1,2"), "\"'=1,2\"");
	assert.equal(escapeCsvCellSafe("xin chào"), "xin chào");

	const errorCsv = buildErrorReportCsv([
		{
			rowId: "row-2",
			rowNumber: 2,
			fields: {
				word: "=CMD|calc",
				definition: "+dangerous",
				category: "-bad",
				difficulty: "@SUM",
				videoUrl: "http://bad.test",
				thumbnailUrl: "",
				tags: "",
				usageExample: "",
				status: "",
			},
			errors: { word: "Ô chứa công thức không được phép." },
			payload: null,
			status: "invalid",
		},
	]);
	assert.ok(errorCsv.startsWith("\uFEFF"));
	assert.ok(errorCsv.includes("'=CMD|calc"));
	assert.ok(errorCsv.includes("'+dangerous"));
	assert.ok(errorCsv.includes("'-bad"));
	assert.ok(errorCsv.includes("'@SUM"));
});

test("checks byte signatures, blocks binary/macro/zip-bomb files, and round-trips generated .xlsx template via read-excel-file", async () => {
	// Empty & > 2MB rejected
	assert.equal(detectImportFileKind(new Uint8Array(0)).kind, "error");
	const oversized = new Uint8Array(MAX_IMPORT_FILE_BYTES + 1);
	oversized.fill(0x41);
	assert.equal(detectImportFileKind(oversized).kind, "error");

	// Binary PNG / PDF / OLE2 .xls / NUL bytes rejected even if named .csv
	assert.equal(
		detectImportFileKind(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))
			.kind,
		"error",
	);
	assert.equal(
		detectImportFileKind(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]))
			.kind,
		"error",
	);
	assert.equal(
		detectImportFileKind(
			new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
		).kind,
		"error",
	);
	assert.equal(
		detectImportFileKind(new Uint8Array([0x61, 0x2c, 0x00, 0x62])).kind,
		"error",
	);

	// Valid CSV with UTF-8 BOM detected
	const csvBytes = new TextEncoder().encode("\uFEFFTừ/cụm từ,Định nghĩa\r\n");
	const detectedCsv = detectImportFileKind(csvBytes);
	assert.equal(detectedCsv.kind, "csv");

	// Generated .xlsx template passes byte signature + ZIP safety AND parses cleanly via read-excel-file
	const xlsxBytes = buildImportTemplateXlsx({
		categoryNames: sampleContext.categories.map((c) => c.name),
		canPublish: true,
	});
	const zipSafety = inspectXlsxZipSafety(xlsxBytes);
	assert.equal(zipSafety.ok, true);
	assert.equal(detectImportFileKind(xlsxBytes).kind, "xlsx");

	const matrix = await readTemplate(xlsxBytes);
	const validated = parseAndValidateMatrix(matrix, sampleContext);
	assert.equal(validated.ok, true);
	if (validated.ok) {
		assert.equal(validated.rows.length, 2);
		assert.deepEqual(
			validated.rows.map((r) => [r.status, r.payload?.categoryId, r.payload?.status]),
			[
				["valid", "51a110ca1d1c700000000021", "DRAFT"],
				["valid", "51a110ca1d1c700000000022", "DRAFT"],
			],
		);
	}

	// Simulated zip bomb: patch uncompressed size in Central Directory to 25 MB (> 20 MB limit)
	const bombBytes = new Uint8Array(xlsxBytes);
	const view = new DataView(bombBytes.buffer);
	for (let i = 0; i < bombBytes.length - 46; i++) {
		if (
			bombBytes[i] === 0x50 &&
			bombBytes[i + 1] === 0x4b &&
			bombBytes[i + 2] === 0x01 &&
			bombBytes[i + 3] === 0x02
		) {
			view.setUint32(i + 24, 25 * 1024 * 1024, true);
			break;
		}
	}
	const bombCheck = inspectXlsxZipSafety(bombBytes);
	assert.equal(bombCheck.ok, false);
	if (!bombCheck.ok) {
		assert.match(bombCheck.message, /20 MB/);
	}

	// Simulated macro workbook: replace filename xl/workbook.xml -> xl/vbaProject.bin in Central Directory
	const macroBytes = new Uint8Array(xlsxBytes);
	const workbookAscii = new TextEncoder().encode("xl/workbook.xml");
	const vbaAscii = new TextEncoder().encode("xl/vbaProj.bin!");
	for (let i = 0; i < macroBytes.length - workbookAscii.length; i++) {
		let match = true;
		for (let j = 0; j < workbookAscii.length; j++) {
			if (macroBytes[i + j] !== workbookAscii[j]) {
				match = false;
				break;
			}
		}
		if (match) {
			// Overwrite inside central directory entry with vbaProject.bin length-matched? Check vba detection:
			const vbaShort = new TextEncoder().encode("xl/vba/test.bin");
			macroBytes.set(vbaShort, i);
		}
	}
	const macroCheck = inspectXlsxZipSafety(macroBytes);
	assert.equal(macroCheck.ok, false);
	assert.equal(vbaAscii.length, workbookAscii.length);
});

test("template dropdowns list exactly the current categories, difficulties and statuses", async () => {
	const categoryNames = [
		`Nhà & <Cửa> "đẹp" 'mới'`,
		"=HYPERLINK(1)",
		"+84",
		"-5",
		"@nhóm",
		"Ký tự\u0000\u0008\uFFFE lạ",
		"Nhà & <Cửa> \"đẹp\" 'mới'", // same name twice: one dropdown entry
	];
	for (const canPublish of [true, false]) {
		const bytes = buildImportTemplateXlsx({ categoryNames, canPublish });
		const entries = readStoredEntries(bytes);
		assert.deepEqual([...entries.keys()].sort(), [
			"[Content_Types].xml",
			"_rels/.rels",
			"xl/_rels/workbook.xml.rels",
			"xl/styles.xml",
			"xl/workbook.xml",
			"xl/worksheets/sheet1.xml",
			"xl/worksheets/sheet2.xml",
		]);
		assert.match(
			entries.get("xl/workbook.xml") ?? "",
			/<sheet name="Nhập từ điển" [^>]*\/><sheet name="Danh sách" [^>]*state="hidden"/,
		);

		const statuses = dictionaryStatusesFor(canPublish);
		const statusEnd = 2 + statuses.length;
		const inputXml = entries.get("xl/worksheets/sheet1.xml") ?? "";
		assert.deepEqual(
			[
				...inputXml.matchAll(
					/<dataValidation type="list"[^>]*showErrorMessage="1"[^>]*sqref="([^"]+)"><formula1>([^<]+)<\/formula1>/g,
				),
			].map((match) => [match[1], match[2]]),
			[
				["C2:C2001", "'Danh sách'!$A$3:$A$8"],
				["D2:D2001", "'Danh sách'!$B$3:$B$5"],
				["I2:I2001", `'Danh sách'!$C$3:$C$${statusEnd}`],
			],
		);

		const listXml = entries.get("xl/worksheets/sheet2.xml") ?? "";
		assert.ok(
			listXml.includes(
				"<t>Nhà &amp; &lt;Cửa&gt; &quot;đẹp&quot; &apos;mới&apos;</t>",
			),
		);
		for (const xml of entries.values()) {
			assert.doesNotMatch(xml, /<f[ >]/);
		}

		const lists = await readTemplate(bytes, 2);
		assert.match(lists[0][0], /Không sửa sheet này/);
		assert.deepEqual(
			lists.slice(2).map((row) => row[0]),
			[
				categoryNames[0],
				"=HYPERLINK(1)",
				"+84",
				"-5",
				"@nhóm",
				"Ký tự lạ",
			],
		);
		assert.deepEqual(
			lists.slice(2, 5).map((row) => row[1]),
			["Cơ bản", "Trung bình", "Nâng cao"],
		);
		assert.deepEqual(
			lists
				.slice(2)
				.map((row) => row[2])
				.filter(Boolean),
			canPublish
				? ["Chưa xuất bản", "Đã xuất bản", "Lưu trữ"]
				: ["Chưa xuất bản", "Lưu trữ"],
		);

		const parsed = parseAndValidateMatrix(await readTemplate(bytes), {
			...sampleContext,
			canPublish,
			categories: categoryNames
				.slice(0, 1)
				.map((name, i) => ({ id: `cat-${i}`, name })),
		});
		assert.equal(parsed.ok, true);
		if (!parsed.ok) return;
		assert.equal(parsed.rows[0].status, "valid");
		assert.equal(parsed.rows[0].payload?.categoryId, "cat-0");
	}
});

test("reports a template row whose category was renamed on the web", async () => {
	const bytes = buildImportTemplateXlsx({
		categoryNames: ["Tên cũ"],
		canPublish: true,
	});
	const parsed = parseAndValidateMatrix(await readTemplate(bytes), sampleContext);
	assert.equal(parsed.ok, true);
	if (!parsed.ok) return;
	assert.deepEqual(
		parsed.rows.map((r) => r.errors.category),
		[
			"Danh mục không tồn tại trong hệ thống.",
			"Danh mục không tồn tại trong hệ thống.",
		],
	);
});

test("enforces max 2000 data rows limit", () => {
	const header = ["Từ/cụm từ", "Định nghĩa", "Danh mục", "URL video"];
	const matrix: string[][] = [header];
	for (let i = 0; i < MAX_IMPORT_ROWS + 1; i++) {
		matrix.push([
			`từ ${i}`,
			`Định nghĩa đầy đủ cho từ ${i}`,
			"Từ điển ký hiệu",
			`/sign-media/w-${i}.mp4`,
		]);
	}
	const result = parseAndValidateMatrix(matrix, sampleContext);
	assert.equal(result.ok, false);
	if (!result.ok) {
		assert.match(result.message, /2000/);
	}
});
