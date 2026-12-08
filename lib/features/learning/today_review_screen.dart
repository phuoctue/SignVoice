import 'package:flutter/material.dart';

import '../../services/api/user_error.dart';
import '../../services/learning/learning_service.dart';
import '../../widgets/ui.dart';
import 'learning_notebook_models.dart';
import 'notebook_widgets.dart';
import 'recall_review_quiz_screen.dart' as recall;
import 'video_review_quiz_screen.dart' as choice;
import 'sentence_unit_screen.dart';

class TodayReviewScreen extends StatefulWidget {
  const TodayReviewScreen({super.key, required this.service});
  final LearningService service;
  @override
  State<TodayReviewScreen> createState() => _TodayReviewScreenState();
}

class _TodayReviewScreenState extends State<TodayReviewScreen> {
  ReviewQueue? queue;
  bool loading = true, starting = false;
  String? error, startError;
  int minutes = 5, request = 0;
  String format = 'RECALL';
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
      startError = null;
    });
    try {
      final data = await widget.service.reviewQueue();
      if (!mounted || ticket != request) return;
      if (data.words == null || data.remaining == null) {
        throw const FormatException();
      }
      setState(() => queue = data);
    } catch (_) {
      if (mounted && ticket == request) {
        setState(() => error = 'Chưa tải được lịch ôn. Hãy thử lại.');
      }
    } finally {
      if (mounted && ticket == request) setState(() => loading = false);
    }
  }

  Future<void> start() async {
    if (starting) return;
    setState(() {
      starting = true;
      startError = null;
    });
    try {
      final quiz = await widget.service.startReview(
        format: format,
        minutes: minutes,
      );
      if (!mounted) return;
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => format == 'RECALL'
              ? recall.ReviewQuizScreen(
                  quizId: quiz['_id'] as String,
                  todayReview: true,
                )
              : choice.ReviewQuizScreen(
                  quizId: quiz['_id'] as String,
                  todayReview: true,
                ),
        ),
      );
      if (mounted) await load();
    } catch (e) {
      if (mounted) {
        setState(
          () => startError = userError(
            e,
            fallback: 'Chưa mở được lượt ôn. Hãy cập nhật lịch ôn và thử lại.',
          ),
        );
      }
    } finally {
      if (mounted) setState(() => starting = false);
    }
  }

  Future<void> openSentence(Map<String, dynamic> item) async {
    if (starting) return;
    setState(() => starting = true);
    try {
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => SentenceUnitScreen(
            topicId: item['topicId'] as String,
            reviewOnly: true,
            initialUnitId: item['unitId'] as String,
          ),
        ),
      );
      if (mounted) await load();
    } finally {
      if (mounted) setState(() => starting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final data = queue;
    return AppPage(
      title: 'Ôn hôm nay',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (loading)
            const Center(
              child: CircularProgressIndicator(
                semanticsLabel: 'Đang tải lịch ôn',
              ),
            )
          else if (error != null)
            NotebookError(message: error!, onRetry: load)
          else if (data != null) ...[
            Text(data.message),
            if (data.degraded)
              TextButton(
                style: notebookButtonStyle,
                onPressed: starting ? null : load,
                child: const Text('Cập nhật lịch ôn'),
              ),
            if (data.hasWords) ...[
              const SizedBox(height: 16),
              Text(
                'Thời lượng',
                style: Theme.of(context).textTheme.titleMedium,
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final value in [5, 10, 15])
                    ChoiceChip(
                      label: Text('$value phút'),
                      selected: minutes == value,
                      padding: const EdgeInsets.symmetric(vertical: 12),
                      materialTapTargetSize: MaterialTapTargetSize.padded,
                      onSelected: starting
                          ? null
                          : (_) => setState(() => minutes = value),
                    ),
                ],
              ),
              const SizedBox(height: 16),
              Text('Hình thức', style: Theme.of(context).textTheme.titleMedium),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final value in [
                    ('RECALL', 'Tự nhớ nghĩa'),
                    ('VIDEO_CHOICE', 'Chọn nghĩa đúng'),
                  ])
                    ChoiceChip(
                      label: Text(value.$2),
                      selected: format == value.$1,
                      padding: const EdgeInsets.symmetric(vertical: 12),
                      materialTapTargetSize: MaterialTapTargetSize.padded,
                      onSelected: starting
                          ? null
                          : (_) => setState(() => format = value.$1),
                    ),
                ],
              ),
              const SizedBox(height: 12),
              const Text(
                'Mỗi lượt tối đa 20 từ và trong mục tiêu còn lại hôm nay. Bài ôn câu được mở riêng bên dưới.',
              ),
              const SizedBox(height: 16),
              FilledButton(
                style: notebookButtonStyle,
                onPressed: starting ? null : start,
                child: Text(starting ? 'Đang mở lượt ôn…' : 'Bắt đầu ôn'),
              ),
            ],
            if (startError != null) ...[
              const SizedBox(height: 12),
              Semantics(liveRegion: true, child: Text(startError!)),
              TextButton(
                style: notebookButtonStyle,
                onPressed: starting ? null : load,
                child: const Text('Cập nhật lịch ôn'),
              ),
            ],
            for (final item in data.items.where(
              (item) => item['type'] == 'SENTENCE',
            )) ...[
              const SizedBox(height: 12),
              OutlinedButton(
                style: notebookButtonStyle,
                onPressed: starting ? null : () => openSentence(item),
                child: Text('Ôn câu: ${item['word']} · ${item['topicTitle']}'),
              ),
            ],
          ],
        ],
      ),
    );
  }
}
