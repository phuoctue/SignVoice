import 'package:flutter/material.dart';

import '../../services/admin/admin_workspace_service.dart';
import '../../widgets/ui.dart';
import '../../services/api/user_error.dart';
import '../../widgets/load_error_notice.dart';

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
    } catch (failure) {
      if (mounted) setState(() => _error = userError(failure));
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
    padding: const EdgeInsets.all(12),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: Semantics(
                header: true,
                child: Text(
                  'Báo chấm sai',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
              ),
            ),
            IconButton(
              tooltip: 'Làm mới báo cáo',
              onPressed: _busy ? null : _load,
              icon: const Icon(Icons.refresh),
            ),
          ],
        ),
        const ExpansionTile(
          tilePadding: EdgeInsets.zero,
          dense: true,
          childrenPadding: EdgeInsets.only(bottom: 8),
          title: Text('Cách ưu tiên báo cáo'),
          children: [
            Text(
              'Ưu tiên từ có nhiều báo cáo; cùng số lượng thì điểm trung bình thấp trước.',
            ),
          ],
        ),
        const SizedBox(height: 8),
        SegmentedButton<String>(
          segments: const [
            ButtonSegment(value: 'OPEN', label: Text('Chưa xử lý')),
            ButtonSegment(value: 'RESOLVED', label: Text('Đã xử lý')),
          ],
          selected: {_status},
          showSelectedIcon: false,
          style: const ButtonStyle(
            minimumSize: WidgetStatePropertyAll(Size(48, 48)),
          ),
          onSelectionChanged: _busy
              ? null
              : (values) {
                  _status = values.single;
                  _page = 1;
                  _load();
                },
        ),
        const SizedBox(height: 8),
        if (_busy)
          const LinearProgressIndicator(semanticsLabel: 'Đang tải báo cáo'),
        if (_error != null)
          LoadErrorNotice(
            locale: const Locale('vi'),
            error: _error!,
            onRetry: _busy ? null : _load,
          ),
        if (!_busy && _error == null && _items.isEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 16),
            child: Column(
              children: [
                Icon(
                  Icons.fact_check_outlined,
                  size: 32,
                  color: Theme.of(context).colorScheme.primary,
                ),
                const SizedBox(height: 8),
                const Text(
                  'Chưa có báo cáo.',
                  style: TextStyle(fontWeight: FontWeight.w600),
                ),
                const SizedBox(height: 8),
                Text(
                  _status == 'OPEN'
                      ? 'Các từ cần thu lại mẫu sẽ xuất hiện khi có phản hồi mới.'
                      : 'Các từ đã xử lý sẽ xuất hiện tại đây.',
                  textAlign: TextAlign.center,
                ),
              ],
            ),
          ),
        for (final item in _items)
          Container(
            margin: const EdgeInsets.symmetric(vertical: 4),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: Theme.of(context).colorScheme.surfaceContainerLow,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(
                color: Theme.of(context).colorScheme.outlineVariant,
              ),
            ),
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
                  'Gần nhất ${MaterialLocalizations.of(context).formatShortDate(DateTime.parse(item['lastSeen'] as String).toLocal())} · ${TimeOfDay.fromDateTime(DateTime.parse(item['lastSeen'] as String).toLocal()).format(context)}',
                ),
                if (_status == 'OPEN')
                  TextButton(
                    style: TextButton.styleFrom(
                      minimumSize: const Size(48, 48),
                    ),
                    onPressed: _busy ? null : () => _resolve(item),
                    child: const Text('Đánh dấu đã thu lại'),
                  ),
              ],
            ),
          ),
        const Divider(),
        Row(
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
            Expanded(
              child: Text(
                'Trang $_page/${_total == 0 ? 1 : (_total / 20).ceil()} · $_total từ',
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.bodySmall,
              ),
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
