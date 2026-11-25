import 'dart:convert';
import 'dart:typed_data';

import 'admin_management_screens.dart' show statusLabels;
import 'admin_media_preview.dart' show adminPreviewUrl;

// Parser and validator behind "Nhập từ file", mirroring the website's
// dictionary-import-data.ts. File content must never reach a log.
const maxImportFileBytes = 2 * 1024 * 1024;
const maxImportRows = 2000;

const importColumns = {
  'word': 'Từ/cụm từ',
  'definition': 'Định nghĩa',
  'category': 'Danh mục',
  'difficulty': 'Độ khó',
  'videoUrl': 'URL video',
  'thumbnailUrl': 'URL ảnh',
  'tags': 'Từ khóa',
  'usageExample': 'Ví dụ',
  'status': 'Trạng thái',
};
const importDifficulties = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'];
List<String> importStatuses(bool canPublish) => [
  'DRAFT',
  if (canPublish) 'PUBLISHED',
  'ARCHIVED',
];
String importLabel(String value) => statusLabels[value] ?? value;

class ImportFileException implements Exception {
  const ImportFileException(this.message);
  final String message;
}

/// One non-empty sheet row and its 1-based position in the source file.
typedef ImportCells = ({int number, List<String> cells});

enum ImportRowState { valid, invalid, skipped, importing, imported, failed }

class ImportRow {
  ImportRow(this.number, this.fields);
  final int number;
  final Map<String, String> fields;
  Map<String, String> errors = {};
  Map<String, dynamic>? payload;
  ImportRowState state = ImportRowState.valid;
  String? serverError;

  bool get hasError =>
      state == ImportRowState.invalid || state == ImportRowState.failed;
  String get message => [?serverError, ...errors.values].join(' • ');
}

class ImportContext {
  const ImportContext({
    required this.categories,
    required this.existingWords,
    required this.canPublish,
    required this.mediaBase,
  });

  /// Category id → name.
  final Map<String, String> categories;
  final Set<String> existingWords;
  final bool canPublish;

  /// Turns `/sign-media/...` into the absolute URL the API requires.
  final Uri mediaBase;
}

const _accents = {
  'a': 'àáảãạăằắẳẵặâầấẩẫậ',
  'e': 'èéẻẽẹêềếểễệ',
  'i': 'ìíỉĩị',
  'o': 'òóỏõọôồốổỗộơờớởỡợ',
  'u': 'ùúủũụưừứửữự',
  'y': 'ỳýỷỹỵ',
  'd': 'đ',
};
final _plainLetters = {
  for (final entry in _accents.entries)
    for (final letter in entry.value.split('')) letter: entry.key,
};

/// Lowercase without Vietnamese marks, for composed and decomposed text alike.
String _fold(String input) => input
    .toLowerCase()
    .replaceAll(RegExp('[̀-ͯ]'), '')
    .split('')
    .map((letter) => _plainLetters[letter] ?? letter)
    .join();

String _lookup(String input) =>
    _fold(input).trim().replaceAll(RegExp(r'\s+'), ' ');

String importWordKey(String word) =>
    word.trim().toLowerCase().replaceAll(RegExp(r'\s+'), ' ');

/// Plain text only: drops control characters except tab and line feed.
String importCellText(String raw) => raw
    .replaceAll('\r\n', '\n')
    .replaceAll('\r', '\n')
    .replaceAll(RegExp(r'[\x00-\x08\x0b-\x1f\x7f]'), '')
    .trim();

bool isImportFormula(String value) =>
    RegExp(r'^[\t\r ]*=').hasMatch(value) ||
    RegExp(
      r'^[\t\r ]*[+\-@](?:[a-z_][a-z0-9_.]*\(|cmd\b|powershell\b|https?:)',
      caseSensitive: false,
    ).hasMatch(value);

bool isImportMediaUrl(String raw) {
  final value = raw.trim();
  if (value.isEmpty || value.length > 2000) return false;
  if (RegExp(
    r'''^/sign-media/(?!.*(?:\.\.|%2e|%2f|%5c))[^\s"'<>\\]+$''',
    caseSensitive: false,
  ).hasMatch(value)) {
    return true;
  }
  return adminPreviewUrl(value) != null && Uri.parse(value).scheme == 'https';
}

/// Decides the type from the bytes alone, never from the file name. Returns the
/// decoded text for CSV and null for a ZIP container (.xlsx).
String? decodeImportCsv(Uint8List bytes) {
  if (bytes.isEmpty) {
    throw const ImportFileException(
      'File rỗng. Vui lòng chọn file có dữ liệu.',
    );
  }
  if (bytes.length > maxImportFileBytes) {
    throw const ImportFileException(
      'File vượt quá giới hạn 2 MB. Vui lòng chia nhỏ file.',
    );
  }
  bool starts(List<int> magic) =>
      bytes.length >= magic.length &&
      Iterable<int>.generate(magic.length).every((i) => bytes[i] == magic[i]);
  if (starts(const [0x50, 0x4b, 0x03, 0x04])) return null;
  if (starts(const [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
    throw const ImportFileException(
      'Không hỗ trợ định dạng .xls cũ hoặc file có mật khẩu. Vui lòng lưu file sang .xlsx hoặc .csv (UTF-8).',
    );
  }
  const binary = [
    [0x25, 0x50, 0x44, 0x46], // PDF
    [0x89, 0x50, 0x4e, 0x47], // PNG
    [0xff, 0xd8, 0xff], // JPEG
    [0x47, 0x49, 0x46], // GIF
    [0x1f, 0x8b], // GZIP
    [0x4d, 0x5a], // EXE/DLL
    [0x7f, 0x45, 0x4c, 0x46], // ELF
    [0xff, 0xfe], // UTF-16 LE
    [0xfe, 0xff], // UTF-16 BE
  ];
  if (bytes.contains(0) || binary.any(starts)) {
    throw const ImportFileException(
      'Định dạng file không hợp lệ. Chỉ chấp nhận file .xlsx hoặc .csv mã hóa UTF-8.',
    );
  }
  try {
    return utf8.decode(bytes);
  } on FormatException {
    throw const ImportFileException(
      'File CSV không đúng mã hóa UTF-8. Vui lòng lưu file dưới dạng CSV UTF-8.',
    );
  }
}

/// RFC 4180 parser: BOM, CRLF/LF/CR, quoted commas, "" and multi-line cells.
List<ImportCells> parseImportCsv(String raw) {
  final text = raw.startsWith('﻿') ? raw.substring(1) : raw;
  final rows = <ImportCells>[];
  var row = <String>[];
  var number = 1;
  final cell = StringBuffer();
  var quoted = false;
  void endCell() {
    row.add(importCellText('$cell'));
    cell.clear();
  }

  void endRow() {
    endCell();
    addImportRow(rows, (number: number++, cells: row));
    row = [];
  }

  for (var i = 0; i < text.length; i++) {
    final char = text[i];
    final next = i + 1 < text.length ? text[i + 1] : '';
    if (quoted) {
      if (char != '"') {
        cell.write(char);
      } else if (next == '"') {
        cell.write('"');
        i++;
      } else {
        quoted = false;
      }
    } else if (char == '"' && cell.isEmpty) {
      quoted = true;
    } else if (char == ',') {
      endCell();
    } else if (char == '\r' || char == '\n') {
      if (char == '\r' && next == '\n') i++;
      endRow();
    } else {
      cell.write(char);
    }
  }
  if (cell.isNotEmpty || row.isNotEmpty) endRow();
  return rows;
}

/// Keeps non-empty rows and stops as soon as the header plus the row limit is
/// exceeded.
void addImportRow(List<ImportCells> rows, ImportCells row) {
  if (row.cells.every((cell) => cell.isEmpty)) return;
  if (rows.length > maxImportRows) {
    throw const ImportFileException(
      'File vượt quá giới hạn $maxImportRows dòng dữ liệu. Vui lòng chia nhỏ file.',
    );
  }
  rows.add(row);
}

const _headerAliases = {
  'word': ['tucumtu', 'tu', 'cumtu', 'muctu', 'word', 'term'],
  'definition': ['dinhnghia', 'nghia', 'mota', 'definition'],
  'category': ['danhmuc', 'chude', 'category', 'categoryname'],
  'difficulty': ['dokho', 'capdo', 'mucdo', 'difficulty'],
  'videoUrl': ['urlvideo', 'urlvideokyhieu', 'videourl', 'video', 'linkvideo'],
  'thumbnailUrl': [
    'urlanh',
    'urlanhminhhoa',
    'thumbnailurl',
    'thumbnail',
    'anh',
    'hinhanh',
    'linkanh',
  ],
  'tags': ['tukhoa', 'the', 'tags', 'tag', 'keywords'],
  'usageExample': ['vidu', 'vidusudung', 'cauvidu', 'usageexample', 'example'],
  'status': ['trangthai', 'status'],
};

/// Splits the header from the data rows and maps every column by its name.
List<ImportRow> buildImportRows(List<ImportCells> sheet) {
  if (sheet.isEmpty) {
    throw const ImportFileException('File không có dữ liệu.');
  }
  final columns = <String, int>{};
  for (final (index, title) in sheet.first.cells.indexed) {
    final token = _fold(title).replaceAll(RegExp('[^a-z0-9]'), '');
    for (final entry in _headerAliases.entries) {
      if (entry.value.contains(token)) {
        columns.putIfAbsent(entry.key, () => index);
      }
    }
  }
  final missing = [
    for (final key in const ['word', 'definition', 'category', 'videoUrl'])
      if (!columns.containsKey(key)) importColumns[key],
  ];
  if (missing.isNotEmpty) {
    throw ImportFileException(
      'Thiếu cột bắt buộc trong dòng tiêu đề: ${missing.join(', ')}. Hãy tải file mẫu để đúng cấu trúc.',
    );
  }
  if (sheet.length == 1) {
    throw const ImportFileException(
      'Không tìm thấy dòng dữ liệu nào bên dưới dòng tiêu đề.',
    );
  }
  return [
    for (final row in sheet.skip(1))
      ImportRow(row.number, {
        for (final key in importColumns.keys)
          key: switch (columns[key]) {
            final index? when index < row.cells.length => row.cells[index],
            _ => '',
          },
      }),
  ];
}

String? _difficulty(String raw) => switch (_lookup(raw)) {
  '' || 'beginner' || 'co ban' || 'de' => 'BEGINNER',
  'intermediate' || 'trung binh' || 'vua' => 'INTERMEDIATE',
  'advanced' || 'nang cao' || 'kho' => 'ADVANCED',
  _ => null,
};

String? _status(String raw, bool canPublish) => switch (_lookup(raw)) {
  '' => canPublish ? 'PUBLISHED' : 'DRAFT',
  'published' || 'da xuat ban' || 'xuat ban' => 'PUBLISHED',
  'draft' || 'nhap' || 'ban nhap' || 'chua xuat ban' => 'DRAFT',
  'archived' || 'luu tru' => 'ARCHIVED',
  _ => null,
};

/// Exact name first; a match without marks counts only when unambiguous.
String? _categoryId(String raw, Map<String, String> categories) {
  final exact = raw.trim().toLowerCase();
  for (final entry in categories.entries) {
    if (entry.value.trim().toLowerCase() == exact) return entry.key;
  }
  final folded = _lookup(raw);
  final matches = [
    for (final entry in categories.entries)
      if (_lookup(entry.value) == folded) entry.key,
  ];
  return matches.length == 1 ? matches.single : null;
}

void _validateRow(ImportRow row, ImportContext context, int? duplicateOf) {
  final fields = row.fields;
  final errors = <String, String>{
    for (final entry in fields.entries)
      if (isImportFormula(entry.value))
        entry.key: 'Ô chứa công thức không được phép (chỉ nhập văn bản thuần).',
  };
  void check(String key, String? error) {
    if (error != null) errors.putIfAbsent(key, () => error);
  }

  final word = fields['word']!, definition = fields['definition']!;
  check(
    'word',
    word.isEmpty
        ? 'Thiếu từ/cụm từ.'
        : word.length > 200
        ? 'Từ/cụm từ tối đa 200 ký tự.'
        : context.existingWords.contains(importWordKey(word))
        ? 'Từ đã tồn tại trong danh sách từ điển đã tải.'
        : duplicateOf != null
        ? 'Trùng từ với dòng $duplicateOf trong file.'
        : null,
  );
  check(
    'definition',
    definition.length < 5
        ? 'Định nghĩa cần ít nhất 5 ký tự.'
        : definition.length > 2000
        ? 'Định nghĩa tối đa 2000 ký tự.'
        : null,
  );
  final category = _categoryId(fields['category']!, context.categories);
  check(
    'category',
    fields['category']!.isEmpty
        ? 'Thiếu danh mục.'
        : category == null
        ? 'Danh mục không tồn tại trong hệ thống.'
        : null,
  );
  final difficulty = _difficulty(fields['difficulty']!);
  check(
    'difficulty',
    difficulty == null
        ? 'Độ khó không hợp lệ (Cơ bản, Trung bình, Nâng cao).'
        : null,
  );
  final video = fields['videoUrl']!, thumbnail = fields['thumbnailUrl']!;
  check(
    'videoUrl',
    video.isEmpty
        ? 'Thiếu URL video.'
        : !isImportMediaUrl(video)
        ? 'URL video phải bắt đầu bằng /sign-media/ hoặc https:// hợp lệ.'
        : null,
  );
  check(
    'thumbnailUrl',
    thumbnail.isNotEmpty && !isImportMediaUrl(thumbnail)
        ? 'URL ảnh phải bắt đầu bằng /sign-media/ hoặc https:// hợp lệ.'
        : null,
  );
  final tags = fields['tags']!
      .split(RegExp('[,;]'))
      .map((tag) => tag.trim())
      .where((tag) => tag.isNotEmpty)
      .toList();
  check(
    'tags',
    tags.length > 20
        ? 'Tối đa 20 từ khóa.'
        : tags.any((tag) => tag.length > 50)
        ? 'Mỗi từ khóa tối đa 50 ký tự.'
        : null,
  );
  final example = fields['usageExample']!;
  check(
    'usageExample',
    example.length > 1000 ? 'Ví dụ tối đa 1000 ký tự.' : null,
  );
  final status = _status(fields['status']!, context.canPublish);
  check(
    'status',
    status == null
        ? 'Trạng thái không hợp lệ (Đã xuất bản, Bản nháp, Lưu trữ).'
        : status == 'PUBLISHED' && !context.canPublish
        ? 'Tài khoản không có quyền xuất bản (hãy chọn Bản nháp hoặc Lưu trữ).'
        : null,
  );
  String absolute(String url) =>
      url.startsWith('/') ? context.mediaBase.resolve(url).toString() : url;
  row.errors = errors;
  row.payload = errors.isNotEmpty
      ? null
      : {
          'word': word,
          'definition': definition,
          'videoUrl': absolute(video),
          'thumbnailUrl': absolute(thumbnail),
          'categoryId': category,
          'difficulty': difficulty,
          'status': status,
          'tags': tags,
          'usageExample': example,
        };
}

/// Re-checks every row; skipped rows no longer count as duplicates.
void validateImportRows(List<ImportRow> rows, ImportContext context) {
  final seen = <String, int>{};
  for (final row in rows) {
    if (row.state == ImportRowState.skipped) continue;
    final key = importWordKey(row.fields['word']!);
    final duplicateOf = seen[key];
    if (key.isNotEmpty) seen.putIfAbsent(key, () => row.number);
    if (row.state == ImportRowState.imported) continue;
    _validateRow(row, context, duplicateOf);
    if (row.payload == null) {
      row.state = ImportRowState.invalid;
    } else if (row.state != ImportRowState.failed) {
      row.state = ImportRowState.valid;
    }
  }
}

/// Neutralizes spreadsheet formulas and quotes per RFC 4180.
String importCsvCell(String raw) {
  final value = RegExp(r'^[\t\r ]*[=+\-@]|^[\t\r]').hasMatch(raw)
      ? "'$raw"
      : raw;
  return value.contains(RegExp('[",\r\n]'))
      ? '"${value.replaceAll('"', '""')}"'
      : value;
}

String buildImportErrorCsv(Iterable<ImportRow> rows) {
  final lines = [
    [...importColumns.values, 'Lý do lỗi'],
    for (final row in rows)
      [for (final key in importColumns.keys) row.fields[key]!, row.message],
  ];
  return '﻿${lines.map((cells) => '${cells.map(importCsvCell).join(',')}\r\n').join()}';
}
