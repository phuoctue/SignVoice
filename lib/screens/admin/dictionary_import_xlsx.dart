import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;
import 'dart:typed_data';

import 'package:xml/xml_events.dart';

import 'dictionary_import_data.dart';

const xlsxMimeType =
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const _maxUncompressed = 20 * 1024 * 1024, _maxEntries = 200, _maxColumns = 64;

/// Entry point for a background isolate: bytes in, non-empty rows out.
List<ImportCells> readImportFile(Uint8List bytes) {
  final csv = decodeImportCsv(bytes);
  return csv == null ? _readXlsx(bytes) : parseImportCsv(csv);
}

/// First sheet as plain text; formulas are dropped and only their last
/// calculated value is kept.
List<ImportCells> _readXlsx(Uint8List bytes) {
  try {
    final zip = _Zip(bytes);
    final sheet = _events(zip.text('xl/workbook.xml')!)
        .whereType<XmlStartElementEvent>()
        .firstWhere((event) => event.localName == 'sheet');
    final sheetId = _attribute(sheet, 'id');
    String? sheetPath, stringsPath;
    for (final event in _events(
      zip.text('xl/_rels/workbook.xml.rels')!,
    ).whereType<XmlStartElementEvent>()) {
      if (event.localName != 'Relationship') continue;
      final target = _attribute(event, 'Target') ?? '';
      final path = target.startsWith('/') ? target.substring(1) : 'xl/$target';
      if (_attribute(event, 'Id') == sheetId) sheetPath = path;
      if ((_attribute(event, 'Type') ?? '').endsWith('/sharedStrings')) {
        stringsPath = path;
      }
    }
    final shared = stringsPath == null
        ? const <String>[]
        : _sharedStrings(zip.text(stringsPath)!);
    return _sheetRows(zip.text(sheetPath!)!, shared);
  } on ImportFileException {
    rethrow;
  } catch (_) {
    throw const ImportFileException(
      'Không thể đọc nội dung file. Vui lòng kiểm tra file .xlsx hợp lệ và không có mật khẩu.',
    );
  }
}

Iterable<XmlEvent> _events(String xml) =>
    parseEvents(xml, validateNesting: true);

String? _attribute(XmlStartElementEvent event, String name) {
  for (final attribute in event.attributes) {
    if (attribute.localName == name) return attribute.value;
  }
  return null;
}

/// Text runs of one cell or shared string, without phonetic hints (rPh).
class _Text {
  final _buffer = StringBuffer();
  bool _open = false;
  int _phonetic = 0;

  void add(XmlEvent event) {
    if (event is XmlStartElementEvent && !event.isSelfClosing) {
      if (event.localName == 'rPh') _phonetic++;
      if (event.localName == 't' || event.localName == 'v') _open = true;
    } else if (event is XmlEndElementEvent) {
      if (event.localName == 'rPh') _phonetic--;
      if (event.localName == 't' || event.localName == 'v') _open = false;
    } else if (_open && _phonetic == 0) {
      if (event is XmlTextEvent) _buffer.write(event.value);
      if (event is XmlCDATAEvent) _buffer.write(event.value);
    }
  }

  String take() {
    final text = '$_buffer';
    _buffer.clear();
    return text;
  }
}

List<String> _sharedStrings(String xml) {
  final strings = <String>[], text = _Text();
  for (final event in _events(xml)) {
    text.add(event);
    if (event is XmlEndElementEvent && event.localName == 'si' ||
        event is XmlStartElementEvent &&
            event.localName == 'si' &&
            event.isSelfClosing) {
      strings.add(text.take());
    }
  }
  return strings;
}

List<ImportCells> _sheetRows(String xml, List<String> shared) {
  final rows = <ImportCells>[], text = _Text();
  var number = 0, column = -1, cells = <String>[];
  String? type;
  for (final event in _events(xml)) {
    text.add(event);
    if (event is XmlStartElementEvent) {
      if (event.localName == 'row') {
        number = int.tryParse(_attribute(event, 'r') ?? '') ?? number + 1;
        column = -1;
        cells = [];
      } else if (event.localName == 'c') {
        column = _columnIndex(_attribute(event, 'r')) ?? column + 1;
        type = _attribute(event, 't');
        text.take();
      }
    } else if (event is XmlEndElementEvent) {
      if (event.localName == 'c' && column < _maxColumns) {
        final raw = text.take();
        while (cells.length <= column) {
          cells.add('');
        }
        cells[column] = importCellText(switch (type) {
          's' => raw.isEmpty ? '' : shared[int.parse(raw)],
          'b' => raw == '1' ? 'true' : 'false',
          _ => raw,
        });
      } else if (event.localName == 'row') {
        addImportRow(rows, (number: number, cells: cells));
      } else if (event.localName == 'sheetData') {
        break;
      }
    }
  }
  return rows;
}

int? _columnIndex(String? reference) {
  final letters = RegExp('^[A-Z]{1,3}').stringMatch(reference ?? '');
  if (letters == null) return null;
  return letters.codeUnits.fold(0, (sum, unit) => sum * 26 + unit - 64) - 1;
}

/// Read-only ZIP reader that bounds every size before and while inflating.
/// Out-of-range offsets throw RangeError, which [_readXlsx] reports.
class _Zip {
  _Zip(this._bytes) : _view = ByteData.sublistView(_bytes) {
    var end = -1;
    final first = math.max(0, _bytes.length - 65557);
    for (var i = _bytes.length - 22; i >= first; i--) {
      if (_u32(i) == 0x06054b50) {
        end = i;
        break;
      }
    }
    if (end < 0) _fail('Cấu trúc file .xlsx không hợp lệ.');
    final count = _u16(end + 10);
    var cursor = _u32(end + 16);
    if (count == 0 || count > _maxEntries) {
      _fail('File .xlsx có số lượng mục không hợp lệ (tối đa $_maxEntries).');
    }
    var total = 0;
    for (var i = 0; i < count; i++) {
      if (_u32(cursor) != 0x02014b50) _fail('Cấu trúc file .xlsx bị hỏng.');
      final packed = _u32(cursor + 20), size = _u32(cursor + 24);
      final nameEnd = cursor + 46 + _u16(cursor + 28);
      final name = utf8
          .decode(
            Uint8List.sublistView(_bytes, cursor + 46, nameEnd),
            allowMalformed: true,
          )
          .replaceAll('\\', '/')
          .toLowerCase();
      if (name.contains('..') ||
          name.startsWith('/') ||
          name.contains('vba') && name.endsWith('.bin')) {
        _fail(
          'Không chấp nhận file Excel chứa macro hoặc đường dẫn không an toàn.',
        );
      }
      total += size;
      // ZIP64 placeholders (0xffffffff) exceed this limit too.
      if (total > _maxUncompressed) {
        _fail(
          'File .xlsx vượt giới hạn giải nén an toàn (20 MB). Vui lòng chia nhỏ file.',
        );
      }
      if (size > 5 * 1024 * 1024 && size > packed * 100) {
        _fail('File .xlsx có tỷ lệ nén bất thường và đã bị chặn.');
      }
      _entries[name] = (
        encrypted: _u16(cursor + 8).isOdd,
        method: _u16(cursor + 10),
        crc: _u32(cursor + 16),
        packed: packed,
        size: size,
        offset: _u32(cursor + 42),
      );
      cursor = nameEnd + _u16(cursor + 30) + _u16(cursor + 32);
    }
    if (!_entries.containsKey('xl/workbook.xml') ||
        !_entries.containsKey('[content_types].xml')) {
      _fail('File nén không phải bảng tính .xlsx hợp lệ.');
    }
  }

  final Uint8List _bytes;
  final ByteData _view;
  final _entries =
      <
        String,
        ({
          bool encrypted,
          int method,
          int crc,
          int packed,
          int size,
          int offset,
        })
      >{};

  static Never _fail(String message) => throw ImportFileException(message);
  int _u16(int offset) => _view.getUint16(offset, Endian.little);
  int _u32(int offset) => _view.getUint32(offset, Endian.little);

  String? text(String name) {
    final entry = _entries[name.toLowerCase()];
    if (entry == null) return null;
    if (entry.encrypted) _fail('Không hỗ trợ file Excel có mật khẩu.');
    if (_u32(entry.offset) != 0x04034b50) _fail('Cấu trúc file .xlsx bị hỏng.');
    final start =
        entry.offset + 30 + _u16(entry.offset + 26) + _u16(entry.offset + 28);
    final data = Uint8List.sublistView(_bytes, start, start + entry.packed);
    final output = _BoundedSink(entry.size);
    switch (entry.method) {
      case 0:
        output.add(data);
      case 8:
        ZLibDecoder(raw: true).startChunkedConversion(output)
          ..add(data)
          ..close();
      default:
        _fail('Kiểu nén trong file .xlsx không được hỗ trợ.');
    }
    final content = output.bytes.takeBytes();
    if (content.length != entry.size || _crc32(content) != entry.crc) {
      _fail('Cấu trúc file .xlsx bị hỏng.');
    }
    return utf8.decode(content);
  }
}

/// Stops inflating as soon as the real output exceeds the declared size.
class _BoundedSink implements Sink<List<int>> {
  _BoundedSink(this.limit);
  final int limit;
  final bytes = BytesBuilder(copy: false);

  @override
  void add(List<int> data) {
    if (bytes.length + data.length > limit) {
      throw const ImportFileException(
        'File .xlsx có kích thước giải nén không khớp và đã bị chặn.',
      );
    }
    bytes.add(data);
  }

  @override
  void close() {}
}

final _crcTable = [
  for (var n = 0; n < 256; n++)
    Iterable<int>.generate(8)
        .fold(n, (crc, _) => crc.isOdd ? 0xedb88320 ^ (crc >> 1) : crc >> 1),
];
int _crc32(List<int> data) {
  var crc = 0xffffffff;
  for (final byte in data) {
    crc = _crcTable[(crc ^ byte) & 0xff] ^ (crc >> 8);
  }
  return crc ^ 0xffffffff;
}

/// Uncompressed ZIP, enough for the small template.
Uint8List _buildZip(Map<String, String> files) {
  final body = BytesBuilder(), directory = BytesBuilder();
  Uint8List header(int size, Map<int, int> u16, Map<int, int> u32) {
    final data = ByteData(size);
    u16.forEach((at, value) => data.setUint16(at, value, Endian.little));
    u32.forEach((at, value) => data.setUint32(at, value, Endian.little));
    return data.buffer.asUint8List();
  }

  files.forEach((path, text) {
    final name = utf8.encode(path), data = utf8.encode(text);
    final crc = _crc32(data), size = data.length, offset = body.length;
    // ZIP 2.0, UTF-8 names, STORE, date 2022-01-01.
    body
      ..add(
        header(
          30,
          {4: 20, 6: 0x800, 12: 0x5421, 26: name.length},
          {0: 0x04034b50, 14: crc, 18: size, 22: size},
        ),
      )
      ..add(name)
      ..add(data);
    directory
      ..add(
        header(
          46,
          {4: 20, 6: 20, 8: 0x800, 14: 0x5421, 28: name.length},
          {0: 0x02014b50, 16: crc, 20: size, 24: size, 42: offset},
        ),
      )
      ..add(name);
  });
  final start = body.length, size = directory.length;
  body
    ..add(directory.takeBytes())
    ..add(
      header(
        22,
        {8: files.length, 10: files.length},
        {0: 0x06054b50, 12: size, 16: start},
      ),
    );
  return body.takeBytes();
}

const _head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const _main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const _rel =
    'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const _package = 'http://schemas.openxmlformats.org/package/2006';
const _sheetType =
    'application/vnd.openxmlformats-officedocument.spreadsheetml';
const _listSheet = 'Danh sách', _listFirstRow = 3;

String _letter(int index) => String.fromCharCode(65 + index);
String _escape(String text) =>
    const HtmlEscape(HtmlEscapeMode.attribute)
        .convert(importCellText(text).replaceAll(RegExp(r'[￾￿]'), ''));

/// Inline strings only, so a value starting with = + - @ is never a formula.
String _sheet(String columns, List<List<String>> rows, [String rest = '']) {
  final xml = StringBuffer(
    '$_head<worksheet xmlns="$_main"><cols>$columns</cols><sheetData>',
  );
  for (final (r, row) in rows.indexed) {
    xml.write('<row r="${r + 1}">');
    for (final (c, value) in row.indexed) {
      if (value.isEmpty) continue;
      xml.write(
        '<c r="${_letter(c)}${r + 1}" s="1" t="inlineStr"><is><t>${_escape(value)}</t></is></c>',
      );
    }
    xml.write('</row>');
  }
  return '$xml</sheetData>$rest</worksheet>';
}

/// Template with dropdowns fed by the current lists; [categoryNames] must not
/// be empty.
Uint8List buildImportTemplate({
  required Iterable<String> categoryNames,
  required bool canPublish,
}) {
  final categories = categoryNames.map(importCellText).toSet().toList();
  final lists = {
    'category': categories,
    'difficulty': importDifficulties.map(importLabel).toList(),
    'status': importStatuses(canPublish).map(importLabel).toList(),
  };
  final keys = importColumns.keys.toList();
  final longest = lists.values.map((list) => list.length).reduce(math.max);
  final validations = StringBuffer();
  for (final (index, entry) in lists.entries.indexed) {
    final title = importColumns[entry.key], source = _letter(index);
    final target = _letter(keys.indexOf(entry.key));
    final lastRow = _listFirstRow + entry.value.length - 1;
    validations.write(
      '<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" '
      'errorTitle="Giá trị không hợp lệ" error="Hãy chọn một giá trị trong danh sách $title." '
      'promptTitle="$title" prompt="Chọn một giá trị trong danh sách." '
      'sqref="${target}2:$target${maxImportRows + 1}">'
      "<formula1>'$_listSheet'!\$$source\$$_listFirstRow:\$$source\$$lastRow</formula1></dataValidation>",
    );
  }
  final guide = keys.length + 2;
  return _buildZip({
    '[Content_Types].xml':
        '$_head<Types xmlns="$_package/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="$_sheetType.sheet.main+xml"/>'
        '<Override PartName="/xl/styles.xml" ContentType="$_sheetType.styles+xml"/>'
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="$_sheetType.worksheet+xml"/>'
        '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="$_sheetType.worksheet+xml"/>'
        '</Types>',
    '_rels/.rels':
        '$_head<Relationships xmlns="$_package/relationships">'
        '<Relationship Id="rId1" Type="$_rel/officeDocument" Target="xl/workbook.xml"/>'
        '</Relationships>',
    'xl/workbook.xml':
        '$_head<workbook xmlns="$_main" xmlns:r="$_rel"><sheets>'
        '<sheet name="Nhập từ điển" sheetId="1" r:id="rId1"/>'
        '<sheet name="$_listSheet" sheetId="2" state="hidden" r:id="rId2"/>'
        '</sheets></workbook>',
    'xl/_rels/workbook.xml.rels':
        '$_head<Relationships xmlns="$_package/relationships">'
        '<Relationship Id="rId1" Type="$_rel/worksheet" Target="worksheets/sheet1.xml"/>'
        '<Relationship Id="rId2" Type="$_rel/worksheet" Target="worksheets/sheet2.xml"/>'
        '<Relationship Id="rId3" Type="$_rel/styles" Target="styles.xml"/>'
        '</Relationships>',
    // Style 1 = Text (numFmt 49) + wrap, so values typed later also stay text.
    'xl/styles.xml':
        '$_head<styleSheet xmlns="$_main">'
        '<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>'
        '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
        '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
        '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
        '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs>'
        '</styleSheet>',
    'xl/worksheets/sheet1.xml': _sheet(
      '<col min="1" max="${keys.length}" width="24" style="1" customWidth="1"/>'
          '<col min="$guide" max="$guide" width="60" customWidth="1"/>',
      [
        [
          ...importColumns.values,
          '',
          'Hướng dẫn: bấm vào ô Danh mục, Độ khó, Trạng thái rồi chọn giá trị trong danh sách. Danh sách lấy từ ứng dụng lúc tải file; nếu danh mục thay đổi, hãy tải lại file mẫu. Xóa 2 dòng mẫu trước khi nhập.',
        ],
        // Examples stay unpublished so a forgotten row never goes public.
        [
          'Từ mẫu 1 (xóa dòng này)',
          'Lời chào lịch sự khi gặp mặt người khác.',
          categories.first,
          importLabel('BEGINNER'),
          '/sign-media/xin-chao.mp4',
          '/sign-media/xin-chao.jpg',
          'chào hỏi, giao tiếp',
          'Xin chào, rất vui được gặp bạn.',
          importLabel('DRAFT'),
        ],
        [
          'Từ mẫu 2 (xóa dòng này)',
          'Biểu thị lòng biết ơn sau khi nhận được sự giúp đỡ.',
          categories.elementAtOrNull(1) ?? categories.first,
          importLabel('INTERMEDIATE'),
          'https://example.com/sign-media/cam-on.mp4',
          '',
          'lịch sự, giao tiếp',
          'Cảm ơn bạn rất nhiều.',
          importLabel('DRAFT'),
        ],
      ],
      '<dataValidations count="${lists.length}">$validations</dataValidations>',
    ),
    'xl/worksheets/sheet2.xml': _sheet(
      '<col min="1" max="3" width="28" style="1" customWidth="1"/>',
      [
        [
          'Không sửa sheet này: đây là nguồn cho các ô chọn ở sheet Nhập từ điển.',
        ],
        [for (final key in lists.keys) importColumns[key]!],
        for (var i = 0; i < longest; i++)
          [for (final list in lists.values) list.elementAtOrNull(i) ?? ''],
      ],
    ),
  });
}
