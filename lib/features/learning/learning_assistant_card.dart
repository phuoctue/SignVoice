import 'package:flutter/material.dart';

import '../../services/learning/learning_service.dart';
import '../../widgets/ui.dart';

class LearningAssistantCard extends StatefulWidget {
  const LearningAssistantCard({
    super.key,
    required this.load,
    required this.onAction,
  });
  final Future<LearningRecord> Function() load;
  final Future<void> Function(LearningRecord) onAction;
  @override
  State<LearningAssistantCard> createState() => _LearningAssistantCardState();
}

class _LearningAssistantCardState extends State<LearningAssistantCard> {
  LearningRecord? data;
  bool loading = true, failed = false;
  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      loading = true;
      failed = false;
    });
    try {
      final result = await widget.load();
      if (mounted) setState(() => data = result);
    } catch (_) {
      if (mounted) setState(() => failed = true);
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final weekly = data?['weekly'] as Map? ?? {};
    final actions = (data?['actions'] as List? ?? []).whereType<Map>().take(3);
    return AppCard(
      key: const ValueKey('learning-assistant'),
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(
            header: true,
            child: Text(
              'Trợ lý học tập',
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
            ),
          ),
          if (loading)
            Semantics(
              liveRegion: true,
              child: Padding(
                padding: EdgeInsets.symmetric(vertical: 12),
                child: Text('Đang chuẩn bị kế hoạch học…'),
              ),
            ),
          if (failed) ...[
            Semantics(
              liveRegion: true,
              child: Text('Chưa tải được trợ lý học tập. Hãy thử lại.'),
            ),
            TextButton(onPressed: _load, child: const Text('Thử lại')),
          ],
          if (!loading && !failed && data != null) ...[
            const SizedBox(height: 12),
            Semantics(
              header: true,
              child: Text(
                'Hôm nay nên làm',
                style: TextStyle(fontWeight: FontWeight.w700),
              ),
            ),
            for (final (index, action) in actions.indexed)
              Padding(
                padding: const EdgeInsets.only(top: 12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      '${index + 1}. ${action['detail']}',
                      style: const TextStyle(height: 1.5),
                    ),
                    const SizedBox(height: 4),
                    OutlinedButton(
                      onPressed: () =>
                          widget.onAction(LearningRecord.from(action)),
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size(44, 44),
                      ),
                      child: Text(
                        '${action['label']}',
                        textAlign: TextAlign.center,
                      ),
                    ),
                  ],
                ),
              ),
            const Divider(height: 24),
            Semantics(
              header: true,
              child: Text(
                'Tuần này',
                style: TextStyle(fontWeight: FontWeight.w700),
              ),
            ),
            const SizedBox(height: 6),
            Text(
              '${weekly['text'] ?? ''}',
              style: const TextStyle(height: 1.5),
            ),
            const SizedBox(height: 6),
            Text(
              weekly['source'] == 'ai'
                  ? 'Nhận xét có AI hỗ trợ'
                  : 'Tổng hợp từ dữ liệu học tập',
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ],
          if (!loading && !failed)
            Align(
              alignment: Alignment.centerRight,
              child: TextButton(
                onPressed: _load,
                child: const Text('Cập nhật'),
              ),
            ),
        ],
      ),
    );
  }
}
