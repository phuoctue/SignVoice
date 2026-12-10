import 'package:flutter/material.dart';

import '../../services/learning/learning_service.dart';
import '../../widgets/ui.dart';
import 'learning_notebook_models.dart';
import 'notebook_widgets.dart';
import 'sentence_unit_screen.dart';

class SentenceMistakesSection extends StatefulWidget {
  const SentenceMistakesSection({super.key, required this.service});
  final LearningService service;
  @override
  State<SentenceMistakesSection> createState() =>
      _SentenceMistakesSectionState();
}

class _SentenceMistakesSectionState extends State<SentenceMistakesSection> {
  SentenceMistakesPage? data;
  int page = 1, request = 0;
  bool loading = true;
  String? error;
  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    final ticket = ++request;
    setState(() {
      loading = true;
      error = null;
      data = null;
    });
    try {
      final result = await widget.service.sentenceMistakes(page: page);
      if (mounted && ticket == request) {
        final lastPage = result.pagination.totalPages < 1
            ? 1
            : result.pagination.totalPages;
        if (page > lastPage) {
          page = lastPage;
          await load();
          return;
        }
        setState(() => data = result);
      }
    } catch (_) {
      if (mounted && ticket == request) {
        setState(() => error = 'Chưa tải được lỗi câu. Hãy thử lại.');
      }
    } finally {
      if (mounted && ticket == request) setState(() => loading = false);
    }
  }

  Future<void> practice(Map<String, dynamic> row) async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => SentenceUnitScreen(
          topicId: row['topicId'] as String,
          initialUnitId: row['unitId'] as String,
          initialContentVersion: row['contentVersion'] as int,
        ),
      ),
    );
    if (mounted) await load();
  }

  String reason(Object? value) => value == 'VERSION_CHANGED'
      ? 'Nội dung đã đổi phiên bản.'
      : value == 'PROGRESS_RESET'
      ? 'Tiến độ đã được đặt lại.'
      : 'Câu hoặc chủ đề đã được lưu trữ hoặc ngừng xuất bản.';
  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      const SizedBox(height: 24),
      Text('Lỗi câu · 7 ngày', style: Theme.of(context).textTheme.titleLarge),
      const SizedBox(height: 8),
      const Text(
        'Chỉ gồm đáp án do máy chủ chấm trong 7 ngày gần nhất. Các lượt cũ tự hết hạn; đây không phải lịch sử đầy đủ.',
      ),
      const SizedBox(height: 12),
      if (loading)
        const Center(
          child: CircularProgressIndicator(semanticsLabel: 'Đang tải lỗi câu'),
        ),
      if (error != null) NotebookError(message: error!, onRetry: load),
      if (data != null) ...[
        Semantics(
          liveRegion: true,
          child: Text(
            '${data!.unresolved} câu cần ôn · ${data!.resolved} đã khắc phục · ${data!.unavailable} không còn khả dụng',
          ),
        ),
        if (data!.pagination.total == 0)
          const Text('Chưa có lỗi câu trong 7 ngày gần nhất.'),
        for (final row in data!.items)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: AppCard(
              padding: const EdgeInsets.all(14),
              child: DefaultTextStyle.merge(
                style: row['available'] == true
                    ? const TextStyle()
                    : TextStyle(
                        color: Theme.of(context).colorScheme.onSurfaceVariant,
                      ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      row['title'] as String,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                    Text(row['topicName'] as String),
                    Text(
                      [
                        if ((row['exerciseTypes'] as List).contains(
                          'WATCH_AND_PICK_MEANING',
                        ))
                          'Hiểu nghĩa',
                        if ((row['exerciseTypes'] as List).contains(
                          'ARRANGE_SIGNS',
                        ))
                          'Sắp xếp',
                      ].join(' · '),
                    ),
                    Text(
                      'Phiên bản ${row['contentVersion']}',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                    const SizedBox(height: 8),
                    Text(
                      row['available'] != true
                          ? 'Không còn khả dụng'
                          : row['resolved'] == true
                          ? 'Đã khắc phục'
                          : 'Cần ôn thêm',
                    ),
                    Text('Sai ${row['misses']}/${row['attempts']} lượt'),
                    if (row['available'] == true)
                      FilledButton(
                        style: notebookButtonStyle,
                        onPressed: () => practice(row),
                        child: const Text('Luyện lại câu'),
                      )
                    else
                      Text(reason(row['unavailableReason'])),
                  ],
                ),
              ),
            ),
          ),
        if (data!.pagination.totalPages > 1)
          NotebookPager(
            page: page,
            pages: data!.pagination.totalPages,
            onPage: (value) {
              page = value;
              load();
            },
          ),
        Text('${data!.pagination.total} mục câu trong 7 ngày'),
        TextButton(
          style: notebookButtonStyle,
          onPressed: load,
          child: const Text('Làm mới lỗi câu'),
        ),
      ],
    ],
  );
}
