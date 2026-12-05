import 'package:flutter/material.dart';

import '../../services/admin/admin_workspace_service.dart';
import '../../widgets/ui.dart';
import '../../services/api/user_error.dart';
import '../../widgets/content_report_button.dart' show contentReportReasons;
import '../staff/staff_workspace_screen.dart';

const contentReportStatuses = {
  'OPEN': 'Chưa xử lý',
  'IN_REVIEW': 'Đang xử lý',
  'RESOLVED': 'Đã xử lý',
  'REJECTED': 'Bỏ qua',
};

class ContentReportsSection extends StatefulWidget {
  const ContentReportsSection({
    super.key,
    required this.service,
    this.counts,
    this.onUpdated,
  });
  final AdminWorkspaceService service;
  final AdminRecord? counts;
  final VoidCallback? onUpdated;
  @override
  State<ContentReportsSection> createState() => _ContentReportsSectionState();
}

class _ContentReportsSectionState extends State<ContentReportsSection> {
  String _status = 'OPEN';
  int _page = 1, _total = 0, _generation = 0;
  bool _busy = true;
  String? _error;
  List<AdminRecord> _items = [];
  final _search = TextEditingController();
  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final generation = ++_generation;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final data = await widget.service.contentReports(
        page: _page,
        status: _status,
        search: _search.text,
      );
      if (mounted && generation == _generation) {
        setState(() {
          _items = (data['items'] as List)
              .map((item) => AdminRecord.from(item as Map))
              .toList();
          _total = (data['total'] as num).toInt();
        });
      }
    } catch (failure) {
      if (mounted && generation == _generation) {
        setState(() => _error = userError(failure));
      }
    } finally {
      if (mounted && generation == _generation) setState(() => _busy = false);
    }
  }

  Future<void> _details(AdminRecord item) async {
    final note = TextEditingController(text: '${item['resolutionNote'] ?? ''}');
    final editable = ['OPEN', 'IN_REVIEW'].contains(item['status']);
    final target = await showDialog<String>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (context, update) => AlertDialog(
          title: Text('${item['entryTitle']}'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text('${contentReportReasons[item['reason']]}'),
                Text('${item['description']}'),
                Text('Người gửi: ${item['reporter']['displayName']}'),
                Text('Người xử lý: ${item['handlerName'] ?? 'Chưa có'}'),
                if (item['handledAt'] != null)
                  Text('Thời gian: ${item['handledAt']}'),
                if (item['entryDeleted'] != true)
                  TextButton(
                    onPressed: () => Navigator.of(dialogContext).push(
                      MaterialPageRoute<void>(
                        builder: (_) => StaffWorkspaceScreen(
                          path: '/staff/content/${item['entryId']}',
                        ),
                      ),
                    ),
                    child: const Text('Xem / sửa mục từ liên quan'),
                  ),
                const Text('Xử lý báo cáo không tự ẩn mục từ.'),
                if (editable)
                  TextField(
                    controller: note,
                    maxLength: 1000,
                    maxLines: 3,
                    decoration: const InputDecoration(
                      labelText: 'Ghi chú xử lý',
                    ),
                    onChanged: (_) => update(() {}),
                  )
                else
                  Text('Ghi chú: ${item['resolutionNote']}'),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Đóng'),
            ),
            if (editable) ...[
              if (item['status'] == 'OPEN')
                TextButton(
                  onPressed: () => Navigator.pop(context, 'IN_REVIEW'),
                  child: const Text('Đang xử lý'),
                ),
              TextButton(
                onPressed: note.text.trim().isEmpty
                    ? null
                    : () => Navigator.pop(context, 'RESOLVED'),
                child: const Text('Đã xử lý'),
              ),
              TextButton(
                onPressed: note.text.trim().isEmpty
                    ? null
                    : () => Navigator.pop(context, 'REJECTED'),
                child: const Text('Bỏ qua'),
              ),
            ],
          ],
        ),
      ),
    );
    final resolutionNote = note.text.trim();
    // The dialog's exit animation can still read its controller.
    await Future<void>.delayed(const Duration(milliseconds: 300));
    note.dispose();
    if (target == null || !mounted) return;
    setState(() => _busy = true);
    try {
      await widget.service.updateContentReport(
        '${item['_id']}',
        target,
        '${item['status']}',
        resolutionNote,
      );
      if (mounted) await _load();
      widget.onUpdated?.call();
    } catch (_) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = 'Báo cáo có thể đã đổi trạng thái. Làm mới để kiểm tra rồi thử lại.';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => AppCard(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'Báo cáo nội dung',
          style: Theme.of(context).textTheme.titleMedium,
        ),
        Wrap(
          spacing: 6,
          children: {'': 'Tất cả', ...contentReportStatuses}.entries
              .map(
                (item) => ChoiceChip(
                  label: Text(item.value),
                  selected: _status == item.key,
                  onSelected: _busy
                      ? null
                      : (_) {
                          _status = item.key;
                          _page = 1;
                          _load();
                        },
                ),
              )
              .toList(),
        ),
        TextField(
          controller: _search,
          decoration: const InputDecoration(labelText: 'Tìm theo mục từ'),
          maxLength: 100,
          onSubmitted: _busy
              ? null
              : (_) {
                  _page = 1;
                  _load();
                },
        ),
        TextButton(
          onPressed: _busy ? null : _load,
          child: const Text('Làm mới / Thử lại'),
        ),
        if (_error != null)
          Text(
            _error!,
            style: TextStyle(color: Theme.of(context).colorScheme.error),
          ),
        if (widget.counts != null)
          Text(
            'Chưa xử lý: ${widget.counts!['open']} · Đang xử lý: ${widget.counts!['inReview']} · Đã xử lý: ${widget.counts!['resolved']} · Bỏ qua: ${widget.counts!['rejected']}',
          ),
        if (_busy) const LinearProgressIndicator(),
        if (!_busy && _items.isEmpty && _error == null)
          const Text('Chưa có báo cáo phù hợp.'),
        for (final item in _items)
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: Text('${item['entryTitle']}'),
            subtitle: Text(
              '${contentReportStatuses[item['status']]} · ${contentReportReasons[item['reason']]}\nNgười gửi: ${item['reporter']['displayName']}',
            ),
            onTap: _busy ? null : () => _details(item),
          ),
        Text('Trang $_page · $_total báo cáo'),
        Wrap(
          children: [
            TextButton(
              onPressed: _busy || _page == 1
                  ? null
                  : () {
                      _page--;
                      _load();
                    },
              child: const Text('Trước'),
            ),
            TextButton(
              onPressed: _busy || _page * 20 >= _total
                  ? null
                  : () {
                      _page++;
                      _load();
                    },
              child: const Text('Sau'),
            ),
          ],
        ),
      ],
    ),
  );
}
