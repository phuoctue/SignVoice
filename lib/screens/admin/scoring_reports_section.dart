import 'package:flutter/material.dart';

import '../../services/admin/admin_workspace_service.dart';
import '../../widgets/ui.dart';

class ScoringReportsSection extends StatefulWidget {
  const ScoringReportsSection({super.key, required this.service});
  final AdminWorkspaceService service;
  @override
  State<ScoringReportsSection> createState() => _ScoringReportsSectionState();
}

class _ScoringReportsSectionState extends State<ScoringReportsSection> {
  int _page = 1, _total = 0;
  String _status = 'OPEN';
  List<AdminRecord> _items = [];
  bool _busy = true;
  String? _error;
  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final data = await widget.service.scoringReports(
        page: _page,
        status: _status,
      );
      if (!mounted) return;
      setState(() {
        _items = (data['items'] as List)
            .map((item) => AdminRecord.from(item as Map))
            .toList();
        _total = (data['total'] as num).toInt();
      });
    } catch (_) {
      if (mounted) setState(() => _error = 'Chưa tải được báo cáo chấm sai.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _resolve(AdminRecord item) async {
    setState(() => _busy = true);
    try {
      await widget.service.resolveScoringReports(
        item['entryId'] as String,
        item['lastSeen'] as String,
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Đã đánh dấu báo cáo đã xử lý.')),
      );
      await _load();
    } catch (_) {
      if (mounted) {
        setState(() {
          _error = 'Chưa đánh dấu được. Vui lòng thử lại.';
          _busy = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => AppCard(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          header: true,
          child: Text(
            'Báo chấm sai · Ưu tiên thu lại mẫu',
            style: Theme.of(context).textTheme.titleMedium,
          ),
        ),
        const Text(
          'Ưu tiên từ có nhiều báo cáo; cùng số lượng thì điểm trung bình thấp trước.',
        ),
        DropdownButtonFormField<String>(
          isExpanded: true,
          initialValue: _status,
          decoration: const InputDecoration(labelText: 'Trạng thái báo cáo'),
          items: const [
            DropdownMenuItem(value: 'OPEN', child: Text('Chưa xử lý')),
            DropdownMenuItem(value: 'RESOLVED', child: Text('Đã xử lý')),
          ],
          onChanged: _busy
              ? null
              : (value) {
                  if (value != null) {
                    _status = value;
                    _page = 1;
                    _load();
                  }
                },
        ),
        TextButton(
          onPressed: _busy ? null : _load,
          child: const Text('Làm mới báo cáo'),
        ),
        if (_busy)
          const LinearProgressIndicator(semanticsLabel: 'Đang tải báo cáo'),
        if (_error != null) Semantics(liveRegion: true, child: Text(_error!)),
        if (!_busy && _error == null && _items.isEmpty)
          const Text('Chưa có báo cáo.'),
        for (final item in _items)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  item['word'] as String,
                  style: const TextStyle(fontWeight: FontWeight.bold),
                ),
                Text(
                  '${item['count']} báo cáo · Điểm TB ${((item['avgScore'] as num) * 100).round()}%',
                ),
                Text(
                  'Gần nhất ${DateTime.parse(item['lastSeen'] as String).toLocal()}',
                ),
                if (_status == 'OPEN')
                  TextButton(
                    style: TextButton.styleFrom(
                      minimumSize: const Size(48, 48),
                    ),
                    onPressed: _busy ? null : () => _resolve(item),
                    child: Text('Đã xử lý: ${item['word']}'),
                  ),
              ],
            ),
          ),
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            TextButton(
              onPressed: _busy || _page <= 1
                  ? null
                  : () {
                      _page--;
                      _load();
                    },
              child: const Text('Trước'),
            ),
            Text('Trang $_page'),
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
