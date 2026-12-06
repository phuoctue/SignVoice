import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:sign_voice/models/user_model.dart';
import 'package:sign_voice/screens/admin/admin_management_screens.dart';
import 'package:sign_voice/screens/admin/dictionary_import_data.dart';
import 'package:sign_voice/screens/admin/dictionary_import_screen.dart';
import 'package:sign_voice/screens/admin/dictionary_import_xlsx.dart';

import 'admin_workspace_test.dart'
    show basicHandler, pumpApp, response, serviceFor;
import 'auth_fixtures.dart';
import 'toast_fixtures.dart';

const header =
    'Từ/cụm từ,Định nghĩa,Danh mục,Độ khó,URL video,URL ảnh,Từ khóa,Ví dụ,Trạng thái';
const categoryId = '123123123123123123123123';
const good =
    'Xin chào,Dùng để chào hỏi.,Chào hỏi,Cơ bản,https://example.com/a.mp4,,,,';

Uint8List csv(List<String> lines) => utf8.encode([header, ...lines].join('\n'));

List<ImportRow> validate(
  List<String> lines, {
  Set<String> existing = const {},
  bool canPublish = true,
  Map<String, String> categories = const {categoryId: 'Chào hỏi'},
}) {
  final rows = buildImportRows(readImportFile(csv(lines)));
  validateImportRows(
    rows,
    ImportContext(
      categories: categories,
      existingWords: existing,
      canPublish: canPublish,
      mediaBase: Uri.parse('https://api.example.com/api/v1'),
    ),
  );
  return rows;
}

Matcher rejects(String message) => throwsA(
  isA<ImportFileException>().having(
    (error) => error.message,
    'message',
    contains(message),
  ),
);

int crc32(List<int> data) {
  var crc = 0xffffffff;
  for (final byte in data) {
    crc ^= byte;
    for (var i = 0; i < 8; i++) {
      crc = crc.isOdd ? 0xedb88320 ^ (crc >> 1) : crc >> 1;
    }
  }
  return crc ^ 0xffffffff;
}

/// Deflated ZIP, as Excel writes it. [declared] forges an uncompressed size.
Uint8List zip(
  Map<String, String> files, {
  Map<String, int> declared = const {},
}) {
  final body = BytesBuilder(), directory = BytesBuilder();
  Uint8List fields(List<(int, int)> values) {
    final out = BytesBuilder();
    for (final (size, value) in values) {
      for (var i = 0; i < size; i++) {
        out.addByte((value >> (8 * i)) & 0xff);
      }
    }
    return out.takeBytes();
  }

  files.forEach((path, text) {
    final name = utf8.encode(path), raw = utf8.encode(text);
    final data = ZLibEncoder(raw: true).convert(raw);
    final shared = [
      (2, 0x800),
      (2, 8),
      (4, 0),
      (4, crc32(raw)),
      (4, data.length),
      (4, declared[path] ?? raw.length),
      (2, name.length),
      (2, 0),
    ];
    final offset = body.length;
    body
      ..add(fields([(4, 0x04034b50), (2, 20), ...shared]))
      ..add(name)
      ..add(data);
    directory
      ..add(
        fields([
          (4, 0x02014b50),
          (2, 20),
          (2, 20),
          ...shared,
          (2, 0),
          (2, 0),
          (2, 0),
          (4, 0),
          (4, offset),
        ]),
      )
      ..add(name);
  });
  final start = body.length, size = directory.length;
  body
    ..add(directory.takeBytes())
    ..add(
      fields([
        (4, 0x06054b50),
        (4, 0),
        (2, files.length),
        (2, files.length),
        (4, size),
        (4, start),
        (2, 0),
      ]),
    );
  return body.takeBytes();
}

Map<String, String> workbook(String sheetData, {String strings = ''}) => {
  '[Content_Types].xml': '<Types/>',
  'xl/workbook.xml': '<workbook xmlns:r="r"><sheets><sheet name="A" sheetId="9" r:id="rId7"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels':
      '<Relationships><Relationship Id="rId7" Type="x/worksheet" Target="worksheets/main.xml"/>'
      '<Relationship Id="rId8" Type="x/sharedStrings" Target="sharedStrings.xml"/></Relationships>',
  'xl/sharedStrings.xml': '<sst>$strings</sst>',
  'xl/worksheets/main.xml':
      '<worksheet><sheetData>$sheetData</sheetData></worksheet>',
};

void main() {
  group('CSV', () {
    test('handles BOM, CRLF, quoted commas, quotes, newlines and blanks', () {
      final rows = parseImportCsv(
        '﻿a,b\r\n\r\n"x, ""y""","dòng 1\r\ndòng 2"\r\n,,\r\nz\u0000\u0007,\r\n',
      );
      expect(rows.map((row) => row.number), [1, 3, 5]);
      expect(rows[0].cells, ['a', 'b']);
      expect(rows[1].cells, ['x, "y"', 'dòng 1\ndòng 2']);
      expect(rows[2].cells, ['z', '']);
    });

    test('type comes from bytes, with the 2 MB and 2000 row limits', () {
      Uint8List bytes(List<int> value) => Uint8List.fromList(value);
      expect(() => readImportFile(bytes([])), rejects('File rỗng'));
      expect(
        () => readImportFile(Uint8List(maxImportFileBytes + 1)),
        rejects('2 MB'),
      );
      expect(() => readImportFile(utf8.encode('%PDF-1.7')), rejects('.xlsx'));
      expect(() => readImportFile(bytes([65, 0, 66])), rejects('.xlsx'));
      expect(() => readImportFile(bytes([0xff, 0xfe, 65])), rejects('.xlsx'));
      expect(() => readImportFile(bytes([65, 0xc3, 0x28])), rejects('UTF-8'));
      expect(
        () => readImportFile(
          bytes([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
        ),
        rejects('.xls cũ'),
      );
      expect(readImportFile(csv(List.filled(2000, good))), hasLength(2001));
      expect(
        () => readImportFile(csv(List.filled(2001, good))),
        rejects('2000 dòng'),
      );
    });
  });

  group('rows', () {
    test('headers match without marks, case or order', () {
      final rows = buildImportRows(
        parseImportCsv(
          'DANH MUC,url video,tu cum tu,Định nghĩa,ghi chú\nc,v,w,d,bỏ\n',
        ),
      );
      expect(rows.single.number, 2);
      expect(rows.single.fields, containsPair('word', 'w'));
      expect(rows.single.fields, containsPair('category', 'c'));
      expect(rows.single.fields, containsPair('status', ''));
      // Decomposed (NFD) marks, as macOS writes them.
      expect(
        buildImportRows(
          parseImportCsv('Từ/cụm từ,definition,category,video\na,b,c,d'),
        ).single.fields['word'],
        'a',
      );
      expect(
        () => buildImportRows(parseImportCsv('Từ\na')),
        rejects('Định nghĩa, Danh mục, URL video'),
      );
      expect(
        () => buildImportRows(parseImportCsv(header)),
        rejects('Không tìm thấy dòng dữ liệu'),
      );
    });

    test('valid row becomes the same payload as the add-word form', () {
      final row = validate([
        'Cảm ơn,Dùng để cảm ơn.,chao hoi,Nâng cao,/sign-media/a.mp4,https://e.com/a.jpg,"x; y,",Ví dụ,Lưu trữ',
      ]).single;
      expect(row.errors, isEmpty);
      expect(row.payload, {
        'word': 'Cảm ơn',
        'definition': 'Dùng để cảm ơn.',
        'videoUrl': 'https://api.example.com/sign-media/a.mp4',
        'thumbnailUrl': 'https://e.com/a.jpg',
        'categoryId': categoryId,
        'difficulty': 'ADVANCED',
        'status': 'ARCHIVED',
        'tags': ['x', 'y'],
        'usageExample': 'Ví dụ',
      });
    });

    test('reports each kind of bad row', () {
      final rows = validate(
        [
          good,
          ',Dùng để chào hỏi.,Lạ,Khó quá,http://example.com/a.mp4,,,,???',
          'xin  CHÀO,Dùng để chào hỏi.,Chào hỏi,,https://example.com/a.mp4,,,,',
          'Tạm biệt,Dùng để chào hỏi.,Chào hỏi,,https://example.com/a.mp4,,,,',
          '=1+1,@SUM(A1),Chào hỏi,,https://example.com/a.mp4,javascript:x,,,',
        ],
        existing: {'tạm biệt'},
      );
      expect(rows[0].state, ImportRowState.valid);
      expect(
        rows[1].errors.keys,
        unorderedEquals([
          'word',
          'category',
          'difficulty',
          'videoUrl',
          'status',
        ]),
      );
      expect(rows[2].errors['word'], 'Trùng từ với dòng 2 trong file.');
      expect(rows[3].errors['word'], contains('đã tồn tại'));
      expect(rows[4].errors['word'], contains('công thức'));
      expect(rows[4].errors['definition'], contains('công thức'));
      expect(rows[4].errors.keys, contains('thumbnailUrl'));
      expect(rows.where((row) => row.payload != null), hasLength(1));
    });

    test('status defaults follow the publish permission', () {
      expect(validate([good]).single.payload!['status'], 'PUBLISHED');
      expect(
        validate([good], canPublish: false).single.payload!['status'],
        'DRAFT',
      );
      expect(
        validate(['$good' 'Đã xuất bản'], canPublish: false).single.errors.keys,
        ['status'],
      );
      // Two categories that only differ by marks stay ambiguous.
      expect(
        validate(
          [good.replaceFirst('Chào hỏi', 'chao hỏi')],
          categories: {'1': 'Chào hỏi', '2': 'Chao hoi'},
        ).single.errors.keys,
        ['category'],
      );
    });

    test('media URLs accept only /sign-media and clean https', () {
      for (final url in ['/sign-media/a.mp4', 'https://e.com/a.mp4?x=1']) {
        expect(isImportMediaUrl(url), isTrue, reason: url);
      }
      for (final url in [
        '/sign-media/../x',
        '/sign-media/%2e%2e/x',
        '/other/a.mp4',
        '//e.com/a',
        'http://e.com/a.mp4',
        'https://',
        'https://e.com/a b',
        'data:video/mp4;base64,AA',
      ]) {
        expect(isImportMediaUrl(url), isFalse, reason: url);
      }
    });

    test('error CSV neutralizes formulas and parses back', () {
      final rows = validate(['=cmd,-1,+2,@x,"a,""b""",,,,']);
      final text = buildImportErrorCsv(rows);
      expect(text, startsWith('﻿Từ/cụm từ,'));
      final cells = parseImportCsv(text)[1].cells;
      expect(cells.take(5), ["'=cmd", "'-1", "'+2", "'@x", 'a,"b"']);
      expect(cells.last, contains('công thức'));
    });
  });

  group('XLSX', () {
    test('reads shared, inline, boolean and formula cells as plain text', () {
      final rows = readImportFile(
        zip(
          workbook(
            '<row r="2"><c r="A2" t="s"><v>1</v></c><c r="C2" t="inlineStr"><is><r><t>a</t></r><r><t>&amp;b</t></r></is></c></row>'
            '<row r="3"/><row r="4"><c r="B4"><v> </v></c></row>'
            '<row r="6"><c r="A6" t="b"><v>1</v></c><c r="B6" t="str"><f>CONCAT("x")</f><v>kết quả</v></c><c r="C6"><v>5</v></c><c r="XFD6"><v>9</v></c></row>',
            strings: '<si><t>x</t></si><si><t>Từ</t><rPh><t>bỏ</t></rPh></si>',
          ),
        ),
      );
      expect(rows.map((row) => row.number), [2, 6]);
      expect(rows[0].cells, ['Từ', '', 'a&b']);
      expect(rows[1].cells, ['true', 'kết quả', '5']);
    });

    test('rejects zip bombs, macros and broken archives', () {
      final book = workbook('<row r="1"><c r="A1"><v>1</v></c></row>');
      const main = 'xl/worksheets/main.xml';
      expect(
        () => readImportFile(zip(book, declared: {main: 21 * 1024 * 1024})),
        rejects('20 MB'),
      );
      expect(
        () => readImportFile(zip(book, declared: {main: 6 * 1024 * 1024})),
        rejects('tỷ lệ nén'),
      );
      // A small declared size cannot hide a large real one.
      expect(
        () => readImportFile(
          zip({...book, main: 'a' * 4000000}, declared: {main: 100}),
        ),
        rejects('không khớp'),
      );
      expect(
        () => readImportFile(zip({...book, 'xl/vbaProject.bin': ''})),
        rejects('macro'),
      );
      expect(
        () => readImportFile(zip({...book, '../x': ''})),
        rejects('không an toàn'),
      );
      expect(
        () => readImportFile(zip({'a.txt': 'x'})),
        rejects('không phải bảng tính'),
      );
      expect(
        () => readImportFile(zip({...book, main: '<worksheet><row>'})),
        rejects('Không thể đọc'),
      );
      final bytes = zip(book);
      expect(
        () => readImportFile(Uint8List.sublistView(bytes, 0, 60)),
        rejects('Cấu trúc'),
      );
      for (var i = 4; i < bytes.length; i += 7) {
        final broken = Uint8List.fromList(bytes)..[i] ^= 0xff;
        try {
          readImportFile(broken);
        } on ImportFileException {
          // Any damage must surface as this one exception type.
        }
      }
    });

    test('template round-trips and carries dropdowns from current lists', () {
      final bytes = buildImportTemplate(
        categoryNames: ['A & B', 'Chào hỏi', 'A & B'],
        canPublish: false,
      );
      final rows = buildImportRows(readImportFile(bytes));
      expect(rows.map((row) => row.fields['category']), ['A & B', 'Chào hỏi']);
      expect(rows.map((row) => row.fields['status']).toSet(), {'Bản nháp'});
      final xml = utf8.decode(bytes, allowMalformed: true);
      expect(xml, contains('sqref="C2:C2001"'));
      expect(xml, contains(r"<formula1>'Danh sách'!$A$3:$A$4</formula1>"));
      expect(xml, contains(r"<formula1>'Danh sách'!$B$3:$B$5</formula1>"));
      expect(xml, contains(r"<formula1>'Danh sách'!$C$3:$C$4</formula1>"));
      expect(xml, isNot(contains('Đã xuất bản')));
    });
  });

  group('screen', () {
    // Parsing runs in a real isolate, so let real time pass.
    Future<void> settle(WidgetTester tester, bool Function() done) async {
      for (var i = 0; i < 100 && !done(); i++) {
        await tester.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 20)),
        );
        await tester.pump(const Duration(milliseconds: 200));
      }
      expect(done(), isTrue);
    }

    bool shown(Finder finder) => finder.evaluate().isNotEmpty;

    Future<void> openWith(
      WidgetTester tester,
      List<String> lines,
      Future<http.Response> Function(http.Request) handler, {
      Size size = const Size(390, 1400),
    }) async {
      await pumpApp(
        tester,
        screen: '/admin/dictionary',
        service: serviceFor(handler),
      );
      tester.view.physicalSize = size;
      await tester.pumpAndSettle();
      final context = tester.element(find.byType(AdminResourceScreen));
      unawaited(
        Navigator.push(
          context,
          MaterialPageRoute<bool>(
            builder: (_) => DictionaryImportScreen(
              pickFile: () async =>
                  XFile.fromData(csv(lines), path: 'tu-dien.csv'),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Chọn file'));
      await settle(tester, () => shown(find.byType(ChoiceChip)));
    }

    String line(String word, {String category = 'Chào hỏi'}) =>
        '$word,Dùng để chào hỏi.,$category,,https://example.com/a.mp4,,,,';

    http.Response json(Object body, int code) => http.Response.bytes(
      utf8.encode(jsonEncode(body)),
      code,
      headers: {'content-type': 'application/json; charset=utf-8'},
    );

    testWidgets('button needs dictionary:write and opens the importer', (
      tester,
    ) async {
      await pumpApp(tester, screen: '/admin/dictionary');
      await tester.tap(find.byTooltip('Nhập từ file'));
      await tester.pumpAndSettle();
      expect(find.byType(DictionaryImportScreen), findsOneWidget);
      expect(find.text('Tải file mẫu (.xlsx)'), findsOneWidget);
    });

    testWidgets('button is hidden without dictionary:write', (tester) async {
      await pumpApp(
        tester,
        screen: '/admin/dictionary',
        user: testUser(role: UserRole.admin).copyWith(
          customRoleId: 'reader',
          permissions: ['admin:access', 'dictionary:read'],
        ),
      );
      expect(find.byType(AdminResourceScreen), findsOneWidget);
      expect(find.byTooltip('Nhập từ file'), findsNothing);
    });

    testWidgets('imports the valid half, then retries the failed row', (
      tester,
    ) async {
      final posted = <String>[];
      var active = 0, peak = 0, failOnce = true;
      await openWith(
        tester,
        [
          for (var i = 0; i < 4; i++) line('Từ $i'),
          line(''),
          line('Từ 0'),
          line('Từ lạ', category: 'Không có'),
          'Thiếu video,Dùng để chào hỏi.,Chào hỏi,,,,,,',
        ],
        (request) async {
          if (request.method != 'POST') return basicHandler(request);
          active++;
          if (active > peak) peak = active;
          await Future<void>.delayed(const Duration(milliseconds: 500));
          active--;
          final body = jsonDecode(request.body) as Map<String, dynamic>;
          if (body['word'] == 'Từ 2' && failOnce) {
            failOnce = false;
            return json({
              'success': false,
              'error': {'message': 'Lỗi thử nghiệm'},
            }, 422);
          }
          posted.add('${body['word']}');
          return response({}, code: 201);
        },
      );
      expect(find.text('Tất cả (8)'), findsOneWidget);
      expect(find.text('Hợp lệ (4)'), findsOneWidget);
      expect(find.text('Lỗi (4)'), findsOneWidget);
      expect(tester.takeException(), isNull);

      await tester.tap(find.text('Nhập 4 dòng hợp lệ'));
      await tester.pump();
      expect(find.text('Đang nhập (0/4)…'), findsOneWidget);
      final result = find.textContaining('Kết quả: ');
      await settle(tester, () => shown(result));
      expect(
        find.text('Kết quả: Đã thêm 3 · Bỏ qua 0 · Lỗi 5'),
        findsOneWidget,
      );
      expect(peak, inInclusiveRange(1, 3));
      expect(posted, hasLength(3));
      await dismissTestToasts(tester);

      await tester.tap(find.text('Thử lại 1 dòng lỗi'));
      await tester.pump();
      await settle(tester, () => shown(result));
      expect(
        find.text('Kết quả: Đã thêm 1 · Bỏ qua 0 · Lỗi 4'),
        findsOneWidget,
      );
      expect(posted.toSet(), {'Từ 0', 'Từ 1', 'Từ 2', 'Từ 3'});
      expect(posted, hasLength(4), reason: 'nothing is sent twice');
      await dismissTestToasts(tester);

      await tester.tap(find.byTooltip('Quay lại').last);
      await tester.pumpAndSettle();
      expect(find.byType(DictionaryImportScreen), findsNothing);
    });

    testWidgets('the list reloads after an import', (tester) async {
      var loads = 0;
      await pumpApp(
        tester,
        screen: '/admin/dictionary',
        service: serviceFor((request) async {
          if (request.url.path.endsWith('/admin/dictionary')) loads++;
          return basicHandler(request);
        }),
      );
      await tester.tap(find.byTooltip('Nhập từ file'));
      await tester.pumpAndSettle();
      final before = loads;
      Navigator.pop(tester.element(find.byType(DictionaryImportScreen)), true);
      await tester.pumpAndSettle();
      expect(loads, before + 1);
    });

    testWidgets('retry does not resend a word the server already has', (
      tester,
    ) async {
      var posts = 0;
      await openWith(tester, [line('Từ 0')], (request) async {
        if (request.method == 'POST') {
          posts++;
          throw http.ClientException('lost response');
        }
        if (request.url.queryParameters['search'] == 'Từ 0') {
          return json({
            'success': true,
            'data': {
              'items': [
                {'word': 'từ 0'},
              ],
              'pagination': {'page': 1, 'pages': 1, 'total': 1},
            },
          }, 200);
        }
        return basicHandler(request);
      });
      await tester.tap(find.text('Nhập 1 dòng hợp lệ'));
      await tester.pump();
      await settle(tester, () => shown(find.text('Thử lại 1 dòng lỗi')));
      await tester.tap(find.text('Thử lại 1 dòng lỗi'));
      await tester.pump();
      await settle(tester, () => shown(find.textContaining('Kết quả: ')));
      expect(posts, 1);
      expect(
        find.text('Kết quả: Đã thêm 0 · Bỏ qua 1 · Lỗi 0'),
        findsOneWidget,
      );
    });

    testWidgets('skip, pause and cancel leave unsent rows importable', (
      tester,
    ) async {
      var posts = 0;
      await openWith(tester, [for (var i = 0; i < 12; i++) line('Từ $i')], (
        request,
      ) async {
        if (request.method != 'POST') return basicHandler(request);
        posts++;
        await Future<void>.delayed(const Duration(milliseconds: 300));
        return response({}, code: 201);
      });
      await tester.tap(find.byTooltip('Bỏ dòng 2'));
      await tester.pump();
      expect(find.text('Nhập 11 dòng hợp lệ'), findsOneWidget);
      await tester.tap(find.byTooltip('Khôi phục dòng 2'));
      await tester.pump();
      await tester.tap(find.text('Nhập 12 dòng hợp lệ'));
      await tester.pump();
      await tester.tap(find.text('Tạm dừng'));
      await tester.pump(const Duration(seconds: 1));
      final paused = posts;
      await tester.pump(const Duration(seconds: 5));
      expect(posts, paused);
      expect(posts, inExclusiveRange(0, 12));
      expect(find.textContaining('Đang tạm dừng'), findsOneWidget);
      await tester.tap(find.text('Hủy nhập'));
      await settle(
        tester,
        () => shown(find.textContaining('Đã dừng nhập: Đã thêm $paused ')),
      );
      expect(posts, paused);
      expect(find.text('Nhập ${12 - paused} dòng hợp lệ'), findsOneWidget);
      await dismissTestToasts(tester);
    });

    for (final width in [360.0, 412.0]) {
      for (final brightness in Brightness.values) {
        testWidgets('no overflow at $width, ${brightness.name}, scale 1.3', (
          tester,
        ) async {
          tester.platformDispatcher.platformBrightnessTestValue = brightness;
          tester.platformDispatcher.textScaleFactorTestValue = 1.3;
          addTearDown(tester.platformDispatcher.clearAllTestValues);
          await openWith(
            tester,
            [
              line('Từ rất dài ' * 12),
              line('Từ lạ', category: 'Danh mục không có ' * 5),
            ],
            basicHandler,
            size: Size(width, 760),
          );
          await tester.drag(find.byType(ListView).last, const Offset(0, -900));
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull);
        });
      }
    }
  });
}
