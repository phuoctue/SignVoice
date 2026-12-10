import 'dart:async';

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
  String format = ReviewQueue.mobileDefaultReviewFormat;
  bool formatRemembered = false;
  bool _userChangedFormat = false;

  @override
  void initState() {
    super.initState();
    unawaited(_loadPreferredFormat());
    load();
  }

  Future<void> _loadPreferredFormat() async {
    final pref = await readPreferredReviewFormat();
    if (!mounted || _userChangedFormat) return;
    setState(() {
      format = pref.format;
      formatRemembered = pref.remembered;
    });
  }

  void _selectFormat(String nextFormat) {
    _userChangedFormat = true;
    setState(() {
      format = nextFormat;
      formatRemembered = true;
    });
    unawaited(writePreferredReviewFormat(nextFormat));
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
    String? nextAction;
    try {
      final quiz = await widget.service.startReview(
        format: format,
        minutes: minutes,
      );
      if (!mounted) return;
      nextAction = await Navigator.of(context).push<String>(
        MaterialPageRoute<String>(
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
    if (mounted &&
        nextAction == 'continue_sentences' &&
        queue?.canStartSentenceSession == true) {
      await openSentenceBatch();
    }
  }

  Future<void> openSentenceBatch({String? initialUnitId}) async {
    if (starting) return;
    setState(() => starting = true);
    try {
      await Navigator.of(context).push<void>(
        MaterialPageRoute<void>(
          builder: (_) => SentenceUnitScreen(
            reviewOnly: true,
            fromTodayReview: true,
            initialUnitId: initialUnitId,
          ),
        ),
      );
      if (mounted) await load();
    } finally {
      if (mounted) setState(() => starting = false);
    }
  }

  Widget _buildStatTile(
    BuildContext context, {
    required String label,
    required String value,
    bool highlightWarn = false,
  }) {
    final scheme = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: scheme.surfaceContainerLow,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: scheme.outlineVariant),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
          ),
          const SizedBox(height: 4),
          Text(
            value,
            style: TextStyle(
              fontSize: 18,
              fontWeight: FontWeight.w800,
              color: highlightWarn ? scheme.error : scheme.onSurface,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildCapAndPlanCard(BuildContext context, ReviewQueue data) {
    final scheme = Theme.of(context).colorScheme;
    final reviewed = data.reviewedToday;
    final limit = data.dailyLimit;
    final remaining = data.remaining;
    final progressText = reviewed != null && limit != null
        ? '$reviewed/$limit'
        : '—';
    final remainingText = remaining != null ? '$remaining lượt' : '—';
    final capReached = remaining == 0;

    final stepWords = data.estimateWordQuestions(minutes);
    final stepSentences = data.sentenceStepCount(minutes);

    return AppCard(
      key: const ValueKey('today-review-cap-card'),
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(data.message),
          const SizedBox(height: 12),
          LayoutBuilder(
            builder: (context, constraints) {
              final twoCols = constraints.maxWidth >= 260;
              final tiles = [
                _buildStatTile(
                  context,
                  label: 'Từ đến hạn',
                  value: data.words == null ? '—' : '${data.words}',
                ),
                _buildStatTile(
                  context,
                  label: 'Câu đến hạn',
                  value: data.sentences == null ? '—' : '${data.sentences}',
                ),
                _buildStatTile(
                  context,
                  label: 'Tiến độ ngày',
                  value: progressText,
                  highlightWarn: capReached,
                ),
                _buildStatTile(
                  context,
                  label: 'Còn lại hôm nay',
                  value: remainingText,
                  highlightWarn: capReached,
                ),
              ];
              if (!twoCols) {
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    for (var i = 0; i < tiles.length; i++) ...[
                      if (i > 0) const SizedBox(height: 8),
                      tiles[i],
                    ],
                  ],
                );
              }
              return Column(
                children: [
                  Row(
                    children: [
                      Expanded(child: tiles[0]),
                      const SizedBox(width: 8),
                      Expanded(child: tiles[1]),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(child: tiles[2]),
                      const SizedBox(width: 8),
                      Expanded(child: tiles[3]),
                    ],
                  ),
                ],
              );
            },
          ),
          if (data.stubborn > 0) ...[
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
              decoration: BoxDecoration(
                color: scheme.secondaryContainer,
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: scheme.outlineVariant),
              ),
              child: Text(
                '${data.stubborn} từ hay sai được ưu tiên ôn trước',
                style: TextStyle(
                  fontSize: 12.5,
                  fontWeight: FontWeight.w700,
                  color: scheme.onSecondaryContainer,
                ),
              ),
            ),
          ],
          if (remaining == 0 && data.totalDueSentences > 0) ...[
            const SizedBox(height: 12),
            OutlinedButton(
              onPressed: starting ? null : () => openSentenceBatch(),
              child: const Text('Tiếp tục ôn câu (mục tiêu mềm)'),
            ),
          ],
          if (data.isMixed || data.isWordsOnly || data.isSentencesOnly) ...[
            const SizedBox(height: 12),
            Container(
              key: const ValueKey('today-review-plan-card'),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: scheme.primaryContainer.withValues(alpha: .45),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(
                  color: scheme.primary.withValues(alpha: .35),
                ),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    data.isMixed
                        ? stepSentences > 0
                            ? 'Lộ trình gộp hôm nay: Bước 1 ôn từ ($stepWords) · Bước 2 ôn câu ($stepSentences)'
                            : 'Lộ trình gộp hôm nay: Bước 1 ôn từ ($stepWords) · Hết mục tiêu sau bước 1'
                        : data.isSentencesOnly
                        ? 'Lộ trình hôm nay: Ôn ${data.sentenceBatchCount} câu đến hạn'
                        : 'Lộ trình hôm nay: Ôn $stepWords từ đến hạn',
                    style: TextStyle(
                      fontSize: 13.5,
                      fontWeight: FontWeight.w700,
                      color: scheme.onSurface,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    data.isMixed
                        ? 'Từ và câu dùng chung mục tiêu ngày. Xong lượt ôn từ, bạn có thể chuyển thẳng sang ôn câu hoặc về hàng đợi mới nhất.'
                        : 'Hoàn tất lượt ôn sẽ cập nhật ngay phần còn lại trong mục tiêu hôm nay.',
                    style: TextStyle(
                      fontSize: 12.5,
                      color: scheme.onSurfaceVariant,
                    ),
                  ),
                  if (data.hasSentenceOverflowBeyondBatch ||
                      data.sentenceCappedByDailyGoal) ...[
                    const SizedBox(height: 4),
                    Text(
                      key: const ValueKey('today-review-sentence-cap-note'),
                      'Hiện có ${data.totalDueSentences} câu đến hạn. Mỗi đợt tối đa ${ReviewQueue.sentenceBatchLimit} câu; mục tiêu ngày là mục tiêu mềm, bạn có thể tiếp tục ôn câu ở đợt sau.',
                      style: TextStyle(
                        fontSize: 12.5,
                        color: scheme.onSurfaceVariant,
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final data = queue;
    final scheme = Theme.of(context).colorScheme;
    final sentenceItems = data == null
        ? const <Map<String, dynamic>>[]
        : data.items.where((item) => item['type'] == 'SENTENCE').toList();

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
            _buildCapAndPlanCard(context, data),
            if (data.degraded)
              TextButton(
                style: notebookButtonStyle,
                onPressed: starting ? null : load,
                child: const Text('Cập nhật lịch ôn'),
              ),
            if (data.canStartWordSession) ...[
              const SizedBox(height: 16),
              Text(
                data.isMixed ? 'Bước 1 · Thời lượng ôn từ' : 'Thời lượng',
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
                          : (_) => _selectFormat(value.$1),
                    ),
                ],
              ),
              const SizedBox(height: 8),
              Text(
                key: const ValueKey('today-review-format-note'),
                formatRemembered
                    ? 'Đang dùng hình thức bạn đã chọn trước đó (${format == 'RECALL' ? 'Tự nhớ nghĩa' : 'Chọn nghĩa đúng'}). Lựa chọn mới sẽ được nhớ cho lần ôn sau.'
                    : 'Mặc định trên điện thoại là Tự nhớ nghĩa (luyện nhớ chủ động). Bạn có thể đổi sang Chọn nghĩa đúng và lựa chọn sẽ được nhớ.',
                style: TextStyle(fontSize: 12.5, color: scheme.onSurfaceVariant),
              ),
              const SizedBox(height: 10),
              Text(
                'Lượt này ước tính tối đa ${data.estimateWordQuestions(minutes)} từ (tối đa 20 từ/lượt và trong mục tiêu còn lại hôm nay).',
              ),
              const SizedBox(height: 16),
              FilledButton(
                key: const ValueKey('today-review-start-btn'),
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
            if (data.canStartSentenceSession) ...[
              const SizedBox(height: 20),
              Text(
                data.isMixed
                    ? 'Bước 2 · Ôn câu đến hạn (${data.sentenceStepCount(minutes)})'
                    : 'Ôn câu đến hạn (${data.sentenceBatchCount})',
                style: Theme.of(context).textTheme.titleMedium,
              ),
              const SizedBox(height: 10),
              if (data.isSentencesOnly)
                FilledButton.icon(
                  key: const ValueKey('today-review-sentences-primary-btn'),
                  style: notebookButtonStyle,
                  onPressed: starting ? null : () => openSentenceBatch(),
                  icon: const Icon(Icons.chat_bubble_outline_rounded, size: 18),
                  label: Text('Ôn câu đến hạn (${data.sentenceBatchCount} câu)'),
                )
              else
                OutlinedButton.icon(
                  key: const ValueKey('today-review-sentences-primary-btn'),
                  style: notebookButtonStyle,
                  onPressed: starting ? null : () => openSentenceBatch(),
                  icon: const Icon(Icons.chat_bubble_outline_rounded, size: 18),
                  label: Text('Ôn ngay ${data.sentenceBatchCount} câu đến hạn'),
                ),
              for (final item in sentenceItems) ...[
                const SizedBox(height: 10),
                OutlinedButton(
                  style: notebookButtonStyle,
                  onPressed: starting
                      ? null
                      : () => openSentenceBatch(
                          initialUnitId: item['unitId'] as String?,
                        ),
                  child: Text('Ôn câu: ${item['word']} · ${item['topicTitle']}'),
                ),
              ],
            ],
          ],
        ],
      ),
    );
  }
}
