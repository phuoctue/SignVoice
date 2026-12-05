import '../../services/api/user_error.dart';
import 'dart:async';
import 'dart:collection';
import 'dart:convert';

import 'package:file_selector/file_selector.dart' show XTypeGroup, openFile;
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';

import '../../providers/auth_provider.dart';
import '../../services/admin/admin_workspace_service.dart';
import '../../services/api/api_config.dart';
import '../../services/api/api_exception.dart';
import '../../widgets/ui.dart';
import 'admin_management_screens.dart';
import 'dictionary_import_data.dart';
import 'dictionary_import_xlsx.dart';

Future<XFile?> _pickImportFile() => openFile(
  acceptedTypeGroups: const [
    XTypeGroup(
      label: 'Excel / CSV',
      extensions: ['xlsx', 'csv'],
      // Android file providers label CSV in several ways; the bytes decide.
      mimeTypes: [
        xlsxMimeType,
        'text/csv',
        'text/comma-separated-values',
        'application/csv',
        'application/vnd.ms-excel',
        'text/plain',
      ],
      uniformTypeIdentifiers: [
        'org.openxmlformats.spreadsheetml.sheet',
        'public.comma-separated-values-text',
        'public.plain-text',
      ],
    ),
  ],
);

/// Bulk import of dictionary entries from .xlsx/.csv. Pops `true` when at
/// least one entry was created.
class DictionaryImportScreen extends StatefulWidget {
  const DictionaryImportScreen({
    super.key,
    this.loadedItems = const [],
    this.pickFile = _pickImportFile,
  });

  /// Entries the list already shows, used to flag duplicates.
  final List<AdminRecord> loadedItems;
  @visibleForTesting
  final Future<XFile?> Function() pickFile;
  @override
  State<DictionaryImportScreen> createState() => _DictionaryImportScreenState();
}

class _DictionaryImportScreenState extends State<DictionaryImportScreen> {
  static const _workers = 3, _spacing = Duration(milliseconds: 120);
  late final AuthProvider _auth;
  late final int _accountEpoch;
  late final String? _accountId;
  final Set<String> _existingWords = {};
  Map<String, String> _categories = {};
  List<ImportRow> _rows = [];
  String? _error, _fileName, _summary;
  bool _loading = true, _busy = false, _running = false, _importedAny = false;
  bool _cancelled = false;
  Completer<void>? _pause;
  int _done = 0, _total = 0;

  /// null = every row, otherwise whether to show rows with errors.
  bool? _errorFilter;

  AdminWorkspaceService get _service => context.read<AdminWorkspaceService>();
  bool get _allowed =>
      mounted &&
      _auth.accountEpoch == _accountEpoch &&
      _auth.user?.id == _accountId &&
      _auth.can('dictionary:write');
  int _count(ImportRowState state) =>
      _rows.where((row) => row.state == state).length;

  @override
  void initState() {
    super.initState();
    _auth = context.read<AuthProvider>();
    _accountEpoch = _auth.accountEpoch;
    _accountId = _auth.user?.id;
    _addExisting(widget.loadedItems);
    unawaited(_loadOptions());
  }

  @override
  void dispose() {
    _cancel();
    super.dispose();
  }

  void _addExisting(Iterable<AdminRecord> items) => _existingWords.addAll(
    items.map((item) => importWordKey('${item['word'] ?? ''}')),
  );

  Future<void> _refreshCategories() async {
    final items = await _service.activeCategories();
    _categories = {
      for (final item in items)
        if ('${item['name'] ?? ''}'.trim().isNotEmpty)
          recordId(item['_id']): '${item['name']}'.trim(),
    };
  }

  /// Like the website, duplicates are checked against the 100 newest entries.
  Future<void> _loadNewestWords() async {
    try {
      for (var page = 1, pages = 1; page <= pages && page <= 5; page++) {
        final data = await _service.list('dictionary', page: page);
        if (!mounted) return;
        pages = data.pages;
        _addExisting(data.items);
      }
    } catch (_) {
      // Duplicate hints are optional; the import itself still works.
    }
  }

  Future<void> _loadOptions() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      await Future.wait([_refreshCategories(), _loadNewestWords()]);
    } catch (error) {
      if (mounted) _error = adminError(error);
    }
    if (mounted) setState(() => _loading = false);
  }

  void _validate() => validateImportRows(
    _rows,
    ImportContext(
      categories: _categories,
      existingWords: _existingWords,
      canPublish: _auth.can('content:publish'),
      mediaBase: Uri.base.resolve(ApiConfig.baseUrl),
    ),
  );

  Future<void> _chooseFile() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final file = await widget.pickFile();
      if (file == null || !_allowed) return;
      if (await file.length() > maxImportFileBytes) {
        throw const ImportFileException(
          'File vượt quá giới hạn 2 MB. Vui lòng chia nhỏ file.',
        );
      }
      final sheet = await compute(readImportFile, await file.readAsBytes());
      if (!mounted) return;
      _rows = buildImportRows(sheet);
      _validate();
      _fileName = file.name;
      _errorFilter = _summary = null;
      _done = _total = 0;
    } on ImportFileException catch (error) {
      _rows = [];
      _error = userError(error.message);
    } catch (_) {
      _rows = [];
      _error = 'Không thể mở file đã chọn. Hãy thử lại.';
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _share(Uint8List bytes, String name, String mimeType) async {
    final box = context.findRenderObject() as RenderBox?;
    await SharePlus.instance.share(
      ShareParams(
        files: [XFile.fromData(bytes, name: name, mimeType: mimeType)],
        fileNameOverrides: [name],
        sharePositionOrigin: box == null
            ? null
            : box.localToGlobal(Offset.zero) & box.size,
      ),
    );
  }

  Future<void> _shareTemplate() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      // Re-read categories so the dropdowns match the app at this moment.
      await _refreshCategories();
      if (!mounted) return;
      if (_categories.isEmpty) {
        _error = 'Hãy tạo danh mục đang hoạt động trước khi tải file mẫu.';
        return;
      }
      await _share(
        buildImportTemplate(
          categoryNames: _categories.values,
          canPublish: _auth.can('content:publish'),
        ),
        'mau-nhap-tu-dien-signvoice.xlsx',
        xlsxMimeType,
      );
    } on ApiException catch (error) {
      _error = userError(error);
    } catch (_) {
      _error = 'Không thể tạo file mẫu. Hãy thử lại.';
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _shareErrors() async {
    try {
      await _share(
        utf8.encode(buildImportErrorCsv(_rows.where((row) => row.hasError))),
        'dong-loi-nhap-tu-dien.csv',
        'text/csv',
      );
    } catch (_) {
      if (mounted) toast(context, 'Chưa mở được trình chia sẻ. Hãy thử lại.');
    }
  }

  void _toggleSkip(ImportRow row) => setState(() {
    row.state = row.state == ImportRowState.skipped
        ? ImportRowState.valid
        : ImportRowState.skipped;
    row.serverError = null;
    _validate();
  });

  void _togglePause() => setState(() {
    if (_pause == null) {
      _pause = Completer<void>();
    } else {
      _resume();
    }
  });

  void _resume() {
    _pause?.complete();
    _pause = null;
  }

  void _cancel() {
    _cancelled = true;
    _resume();
  }

  Future<void> _run(ImportRowState from) async {
    final queue = Queue.of(_rows.where((row) => row.state == from));
    if (_running || queue.isEmpty || !_allowed) return;
    final retry = from == ImportRowState.failed, service = _service;
    var added = 0, failed = 0, nextSlot = DateTime.now();
    setState(() {
      _running = true;
      _cancelled = false;
      _summary = null;
      _done = 0;
      _total = queue.length;
    });

    Future<void> worker() async {
      while (queue.isNotEmpty) {
        await _pause?.future;
        // Evenly spaced requests keep a long import gentle on the server.
        final now = DateTime.now();
        final slot = nextSlot.isAfter(now) ? nextSlot : now;
        nextSlot = slot.add(_spacing);
        if (slot.isAfter(now)) await Future<void>.delayed(slot.difference(now));
        if (_cancelled || !_allowed) return;
        if (_pause != null || queue.isEmpty) continue;
        final row = queue.removeFirst();
        setState(() {
          row.state = ImportRowState.importing;
          row.serverError = null;
        });
        final payload = row.payload!, word = '${row.payload!['word']}';
        final key = importWordKey(word);
        try {
          // A lost response may have hidden a successful save.
          final saved =
              retry &&
              (await service.list(
                'dictionary',
                search: word.length > 100 ? word.substring(0, 100) : word,
              )).items.any((item) => importWordKey('${item['word']}') == key);
          if (!_allowed) return;
          if (saved) {
            row.state = ImportRowState.skipped;
            row.serverError = 'Từ đã có trong từ điển, không gửi lại.';
          } else {
            await service.save('dictionary', payload);
            row.state = ImportRowState.imported;
            _importedAny = true;
            added++;
          }
          _existingWords.add(key);
        } catch (error) {
          failed++;
          final limited = error is ApiException && error.statusCode == 429;
          row.state = ImportRowState.failed;
          row.serverError = limited
              ? 'Quá giới hạn tốc độ máy chủ (429). Vui lòng thử lại sau.'
              : adminError(error);
          if (limited) {
            nextSlot = DateTime.now().add(const Duration(milliseconds: 1200));
          }
        }
        _done++;
        if (!mounted) return;
        setState(() {});
      }
    }

    await Future.wait([for (var i = 0; i < _workers; i++) worker()]);
    if (!mounted) return;
    setState(() {
      _running = false;
      _pause = null;
      // Rows left in the queue keep their state and can be imported later.
      final skipped = _count(ImportRowState.skipped) + queue.length;
      _summary =
          '${_cancelled ? 'Đã dừng nhập' : 'Kết quả'}: Đã thêm $added · Bỏ qua $skipped · Lỗi ${failed + _count(ImportRowState.invalid)}';
    });
    if (added > 0) toast(context, 'Đã nhập thành công $added mục từ điển.');
  }

  @override
  Widget build(BuildContext context) {
    final canWrite =
        context.watch<AuthProvider>().can('dictionary:write') && _allowed;
    final ready = canWrite && !_loading && !_busy && !_running;
    final valid = _count(ImportRowState.valid);
    final visible = _errorFilter == null
        ? _rows
        : _rows
              .where(
                (row) =>
                    row.hasError == _errorFilter &&
                    row.state != ImportRowState.skipped,
              )
              .toList();
    return PopScope(
      canPop: !_running && !_importedAny,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && !_running) Navigator.pop(context, _importedAny);
      },
      child: AppPage(
        title: 'Nhập từ điển từ file',
        showBack: !_running,
        scroll: false,
        padding: EdgeInsets.zero,
        footerInBody: true,
        footer: _running
            ? _runControls()
            : _rows.isEmpty
            ? null
            : Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (_summary != null) ...[
                    Semantics(
                      liveRegion: true,
                      child: Notice(
                        _summary!,
                        icon: Icons.check_circle_outline,
                      ),
                    ),
                    const SizedBox(height: 8),
                  ],
                  AppButton(
                    'Nhập $valid dòng hợp lệ',
                    icon: Icons.upload_outlined,
                    onPressed: ready && valid > 0
                        ? () => _run(ImportRowState.valid)
                        : null,
                  ),
                ],
              ),
        child: ListView.builder(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 24),
          itemCount: visible.length + 1,
          itemBuilder: (context, index) => index == 0
              ? _header(canWrite, ready)
              : _rowCard(visible[index - 1], ready),
        ),
      ),
    );
  }

  Widget _runControls() => Column(
    mainAxisSize: MainAxisSize.min,
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Text(
        _pause != null
            ? 'Đang tạm dừng ($_done/$_total)'
            : 'Đang nhập ($_done/$_total)…',
        textAlign: TextAlign.center,
      ),
      const SizedBox(height: 8),
      LinearProgressIndicator(
        value: _done / _total,
        semanticsLabel: 'Tiến độ nhập từ điển',
      ),
      const SizedBox(height: 8),
      Row(
        children: [
          Expanded(
            child: AppButton(
              _pause != null ? 'Tiếp tục' : 'Tạm dừng',
              compact: true,
              outlined: true,
              onPressed: _togglePause,
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: AppButton(
              'Hủy nhập',
              compact: true,
              outlined: true,
              color: Theme.of(context).colorScheme.error,
              onPressed: _cancelled ? null : () => setState(_cancel),
            ),
          ),
        ],
      ),
    ],
  );

  Widget _header(bool canWrite, bool ready) {
    final theme = Theme.of(context);
    final invalid = _count(ImportRowState.invalid);
    final failed = _count(ImportRowState.failed);
    final errors = invalid + failed;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (_rows.isEmpty) ...[
          Text(
            'Tải file mẫu có sẵn ô chọn theo danh mục hiện tại, điền từ, rồi chọn file .xlsx hoặc .csv (UTF-8). Giới hạn 2 MB, tối đa $maxImportRows dòng.',
            style: theme.textTheme.bodySmall,
          ),
          const SizedBox(height: 8),
          Text(
            'Cột hỗ trợ: ${importColumns.values.join(', ')}.',
            style: theme.textTheme.bodySmall,
          ),
          const SizedBox(height: 12),
        ],
        if (!canWrite)
          const Notice('Tài khoản không có quyền thêm mục từ điển.')
        else ...[
          AppButton(
            'Chọn file',
            compact: true,
            icon: Icons.upload_file_outlined,
            busy: _busy || _loading,
            onPressed: ready && _categories.isNotEmpty ? _chooseFile : null,
          ),
          const SizedBox(height: 8),
          AppButton(
            'Tải file mẫu (.xlsx)',
            compact: true,
            outlined: true,
            icon: Icons.download_outlined,
            onPressed: ready ? _shareTemplate : null,
          ),
        ],
        if (_error != null) ...[
          const SizedBox(height: 12),
          Semantics(
            liveRegion: true,
            child: Notice(
              _error!,
              color: theme.colorScheme.error,
              icon: Icons.error_outline,
            ),
          ),
        ],
        if (!_loading && _categories.isEmpty && canWrite) ...[
          const SizedBox(height: 12),
          const Text('Cần có danh mục đang hoạt động để nhập từ điển.'),
          TextButton(
            onPressed: ready ? _loadOptions : null,
            child: const Text('Tải lại danh mục'),
          ),
        ],
        if (!_running && failed > 0) ...[
          const SizedBox(height: 8),
          AppButton(
            'Thử lại $failed dòng lỗi',
            compact: true,
            secondary: true,
            icon: Icons.refresh,
            onPressed: ready ? () => _run(ImportRowState.failed) : null,
          ),
        ],
        if (!_running && errors > 0) ...[
          const SizedBox(height: 8),
          AppButton(
            'Chia sẻ file lỗi (.csv)',
            compact: true,
            outlined: true,
            icon: Icons.ios_share,
            onPressed: ready ? _shareErrors : null,
          ),
        ],
        if (_rows.isNotEmpty) ...[
          const SizedBox(height: 16),
          Text(
            'File: $_fileName',
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: theme.textTheme.titleSmall,
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 4,
            children: [
              for (final (value, label) in [
                (null, 'Tất cả (${_rows.length})'),
                (
                  false,
                  'Hợp lệ (${_rows.length - errors - _count(ImportRowState.skipped)})',
                ),
                (true, 'Lỗi ($errors)'),
              ])
                ChoiceChip(
                  label: Text(label),
                  selected: _errorFilter == value,
                  onSelected: (_) => setState(() => _errorFilter = value),
                ),
            ],
          ),
          const SizedBox(height: 10),
        ],
      ],
    );
  }

  Widget _rowCard(ImportRow row, bool ready) {
    final theme = Theme.of(context), scheme = theme.colorScheme;
    final (label, icon, color) = switch (row.state) {
      ImportRowState.valid => ('Hợp lệ', Icons.check, scheme.primary),
      ImportRowState.importing => ('Đang nhập', Icons.sync, scheme.primary),
      ImportRowState.imported => ('Đã thêm', Icons.done_all, scheme.primary),
      ImportRowState.skipped => (
        'Bỏ qua',
        Icons.skip_next,
        scheme.onSurfaceVariant,
      ),
      _ => ('Lỗi', Icons.error_outline, scheme.error),
    };
    final payload = row.payload;
    final skipped = row.state == ImportRowState.skipped;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: AppCard(
        key: ValueKey('import-row-${row.number}'),
        padding: const EdgeInsets.fromLTRB(14, 10, 6, 10),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Wrap(
                    spacing: 6,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      Icon(icon, size: 16, color: color),
                      Text(
                        'Dòng ${row.number} · $label',
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: color,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text(
                    row.fields['word']!.isEmpty ? '—' : row.fields['word']!,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                  Text(
                    [
                      row.fields['category']!,
                      if (payload != null) ...[
                        importLabel('${payload['difficulty']}'),
                        importLabel('${payload['status']}'),
                      ],
                    ].where((part) => part.isNotEmpty).join(' · '),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: theme.textTheme.bodySmall,
                  ),
                  if (row.hasError || row.serverError != null)
                    Text(
                      row.message,
                      style: theme.textTheme.bodySmall?.copyWith(color: color),
                    ),
                ],
              ),
            ),
            if (row.state != ImportRowState.imported)
              IconButton(
                tooltip: skipped
                    ? 'Khôi phục dòng ${row.number}'
                    : 'Bỏ dòng ${row.number}',
                onPressed: ready ? () => _toggleSkip(row) : null,
                icon: Icon(skipped ? Icons.undo : Icons.close, size: 20),
              ),
          ],
        ),
      ),
    );
  }
}
