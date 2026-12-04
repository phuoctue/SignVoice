import 'package:flutter/material.dart';

import '../../core/navigation.dart';
import '../../services/learning/learning_service.dart';
import '../../services/learning/sentence_service.dart';
import '../../widgets/ui.dart';
import '../learning/learning_retention.dart';

/// The last successful reads stay in this account-keyed widget's memory only.
class TodayReviewCard extends StatefulWidget {
  const TodayReviewCard({
    super.key,
    required this.service,
    this.enabled = true,
  });
  final LearningService service;
  final bool enabled;

  @override
  State<TodayReviewCard> createState() => _TodayReviewCardState();
}

class _TodayReviewCardState extends State<TodayReviewCard>
    with WidgetsBindingObserver {
  LearningPage? progress;
  LearningRecord? continuation, insights;
  bool loading = false, refreshing = false, busy = false;
  String? error, insightError, quizError;
  int request = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    if (widget.enabled) load();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    request++;
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && widget.enabled) load();
  }

  Future<void> load() async {
    if (refreshing) return;
    final current = ++request;
    setState(() {
      loading = true;
      refreshing = true;
      error = insightError = quizError = null;
    });
    await Future.wait([
      () async {
        try {
          // Server summary includes REMEMBERED words whose review date is due.
          final result = await widget.service.progress(stage: 'REVIEW');
          LearningRecord? next;
          if (count(result.summary, 'review') == 0 &&
              count(result.summary, 'total') > 0) {
            final learning = await widget.service.progress(stage: 'LEARNING');
            if (learning.items.isNotEmpty) next = learning.items.first;
          }
          if (!mounted || current != request) return;
          setState(() {
            progress = result;
            continuation = next;
            loading = false;
          });
        } catch (_) {
          if (mounted && current == request) {
            setState(() {
              loading = false;
              error = 'Chưa tải được lịch ôn. Hãy thử lại khi có kết nối.';
            });
          }
        }
      }(),
      () async {
        try {
          final result = await widget.service.insights(days: 30);
          if (mounted && current == request) setState(() => insights = result);
        } catch (_) {
          if (mounted && current == request) {
            setState(
              () => insightError =
                  'Chưa cập nhật được mục tiêu và chuỗi ngày học.',
            );
          }
        }
      }(),
    ]);
    if (mounted && current == request) setState(() => refreshing = false);
  }

  int count(Map value, String key) => (value[key] as num? ?? 0).toInt();
  Map topic(LearningRecord row) => row['topic'] as Map? ?? {};

  Future<void> navigate(String route) async {
    await pushAppRoute(context, route);
    if (mounted && widget.enabled) {
      // A read started before practice must not replace the updated progress.
      request++;
      refreshing = false;
      await load();
    }
  }

  Future<void> review(LearningRecord row) async {
    if (busy) return;
    setState(() {
      busy = true;
      quizError = null;
    });
    try {
      final quiz = await widget.service.startQuiz('${topic(row)['_id']}');
      if (!mounted) return;
      await navigate('/learn/quiz/${quiz['_id']}');
    } catch (_) {
      if (mounted) {
        setState(() => quizError = 'Chưa mở được bài ôn. Hãy thử lại.');
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Widget _loadingSkeleton(ColorScheme scheme) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SizedBox(height: 8),
        FractionallySizedBox(
          widthFactor: 0.62,
          child: Container(
            height: 18,
            decoration: BoxDecoration(
              color: scheme.surfaceContainerHighest,
              borderRadius: BorderRadius.circular(8),
            ),
          ),
        ),
        const SizedBox(height: 10),
        FractionallySizedBox(
          widthFactor: 0.88,
          child: Container(
            height: 13,
            decoration: BoxDecoration(
              color: scheme.surfaceContainerHigh,
              borderRadius: BorderRadius.circular(6),
            ),
          ),
        ),
        const SizedBox(height: 10),
        Text(
          'Đang tải lịch ôn…',
          style: TextStyle(fontSize: 13, color: scheme.onSurfaceVariant),
        ),
      ],
    );
  }

  Widget goals(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final data = insights!;
    final today = data['today'] as Map? ?? {};
    final goals = data['goals'] as Map? ?? {};
    final retention = data['retention'] as Map?;
    final streak = count(retention?['streak'] as Map? ?? {}, 'days');
    return Container(
      margin: const EdgeInsets.only(top: 14),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: scheme.surfaceContainerLow,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: scheme.outlineVariant),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              ExcludeSemantics(
                child: Icon(
                  streak > 0
                      ? Icons.local_fire_department_outlined
                      : Icons.auto_awesome_outlined,
                  size: 18,
                  color: scheme.primary,
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  streak == 0
                      ? 'Mỗi lần học đều là một bước tiến.'
                      : 'Chuỗi ngày học: $streak ngày',
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            'Mục tiêu hôm nay: ${count(today, 'newWords')}/${count(goals, 'newWords')} từ mới · '
            '${count(today, 'reviewed')}/${count(goals, 'reviewWords')} từ ôn',
            style: TextStyle(
              fontSize: 13,
              height: 1.4,
              color: scheme.onSurface,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            'Học theo nhịp của bạn, từng chút một.',
            style: TextStyle(fontSize: 12.5, color: scheme.onSurfaceVariant),
          ),
          const SizedBox(height: 4),
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton.icon(
              style: TextButton.styleFrom(
                minimumSize: const Size(48, 48),
                padding: const EdgeInsets.symmetric(horizontal: 6),
              ),
              onPressed: () => navigate('/learn/insights'),
              icon: const Icon(Icons.bar_chart_rounded, size: 18),
              label: const Text('Xem tiến độ và mục tiêu'),
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final warningColor = dark
        ? const Color(0xFFFCD34D)
        : const Color(0xFFB45309);
    final data = progress;
    final due = data == null ? 0 : count(data.summary, 'review');
    final sentenceDue = data == null
        ? 0
        : count(data.summary, 'sentenceReview');
    final totalEnrolled = data == null ? 0 : count(data.summary, 'total');
    final firstDue = data == null || data.items.isEmpty
        ? null
        : data.items.first;
    final batch = firstDue == null
        ? 0
        : count(firstDue['summary'] as Map? ?? {}, 'review').clamp(0, 10);
    final buttonStyle = FilledButton.styleFrom(
      minimumSize: const Size(48, 48),
      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
    );
    final secondaryButtonStyle = OutlinedButton.styleFrom(
      minimumSize: const Size(48, 48),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
    );

    final reviewCard = AppCard(
      padding: const EdgeInsets.all(18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Semantics(
                  header: true,
                  child: const Heading('Ôn tập hôm nay', size: 20),
                ),
              ),
              if (widget.enabled)
                IconButton(
                  tooltip: 'Cập nhật lịch ôn',
                  onPressed: refreshing || busy ? null : load,
                  icon: const Icon(Icons.refresh),
                ),
            ],
          ),
          if (loading && data == null)
            _loadingSkeleton(scheme)
          else if (!widget.enabled ||
              (data != null && totalEnrolled == 0 && sentenceDue == 0)) ...[
            const SizedBox(height: 6),
            Text(
              'Bắt đầu với vài ký hiệu quen thuộc.',
              style: TextStyle(
                fontSize: 14,
                height: 1.45,
                color: scheme.onSurfaceVariant,
              ),
            ),
            const SizedBox(height: 14),
            FilledButton.icon(
              style: buttonStyle,
              onPressed: () => navigate('/learn'),
              icon: const Icon(Icons.play_arrow_rounded, size: 20),
              label: const Text('Bắt đầu học'),
            ),
          ] else if (data != null && due > 0) ...[
            const SizedBox(height: 6),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Text(
                  '$due từ đến hạn ôn tập',
                  style: const TextStyle(
                    fontSize: 17,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                if (sentenceDue > 0)
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 4,
                    ),
                    decoration: BoxDecoration(
                      color: warningColor.withValues(alpha: dark ? .18 : .12),
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(
                        color: warningColor.withValues(alpha: dark ? .42 : .32),
                      ),
                    ),
                    child: Text(
                      '$sentenceDue câu cần ôn',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        color: warningColor,
                      ),
                    ),
                  ),
              ],
            ),
            if (firstDue != null) ...[
              const SizedBox(height: 6),
              Text(
                'Bắt đầu với ${topic(firstDue)['name']}. Mỗi lượt tối đa 10 từ.',
                style: TextStyle(
                  fontSize: 13.5,
                  height: 1.45,
                  color: scheme.onSurfaceVariant,
                ),
              ),
              const SizedBox(height: 14),
              FilledButton.icon(
                style: buttonStyle,
                onPressed: busy || loading ? null : () => review(firstDue),
                icon: const Icon(Icons.play_arrow_rounded, size: 20),
                label: Text(busy ? 'Đang mở bài ôn…' : 'Ôn $batch từ'),
              ),
            ],
            if (sentenceDue > 0) ...[
              const SizedBox(height: 10),
              OutlinedButton.icon(
                key: const ValueKey('home-review-sentence-cta'),
                style: secondaryButtonStyle,
                onPressed: busy || loading
                    ? null
                    : () => navigate(sentenceReviewRoute()),
                icon: const Icon(Icons.chat_bubble_outline_rounded, size: 18),
                label: Text('Ôn $sentenceDue câu đến hạn'),
              ),
            ],
          ] else if (data != null && sentenceDue > 0) ...[
            const SizedBox(height: 6),
            Text(
              '$sentenceDue câu đến hạn ôn tập',
              style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 6),
            Text(
              'Xem lại video người ký thật và chọn nghĩa đúng để giữ nhịp ghi nhớ câu dài hạn.',
              style: TextStyle(
                fontSize: 13.5,
                height: 1.45,
                color: scheme.onSurfaceVariant,
              ),
            ),
            const SizedBox(height: 14),
            FilledButton.icon(
              key: const ValueKey('home-review-sentence-cta'),
              style: buttonStyle,
              onPressed: busy || loading
                  ? null
                  : () => navigate(sentenceReviewRoute()),
              icon: const Icon(Icons.play_arrow_rounded, size: 20),
              label: Text('Ôn $sentenceDue câu'),
            ),
            if (continuation != null) ...[
              const SizedBox(height: 10),
              OutlinedButton(
                style: secondaryButtonStyle,
                onPressed: () => navigate(
                  '/learn/topic/${topic(continuation!)['_id']}?study=1',
                ),
                child: Text('Học tiếp: ${topic(continuation!)['name']}'),
              ),
            ],
          ] else if (data != null) ...[
            const SizedBox(height: 6),
            const Text(
              'Bạn đã ôn đủ lúc này!',
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 14),
            FilledButton.icon(
              style: buttonStyle,
              onPressed: () => navigate(
                continuation == null
                    ? '/learn'
                    : '/learn/topic/${topic(continuation!)['_id']}?study=1',
              ),
              icon: const Icon(Icons.play_arrow_rounded, size: 20),
              label: Text(
                continuation == null
                    ? 'Khám phá chủ đề mới'
                    : 'Học tiếp: ${topic(continuation!)['name']}',
              ),
            ),
          ],
          if (insights != null) goals(context),
          if (error != null || insightError != null) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: scheme.surfaceContainerLow,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: scheme.outlineVariant),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    error ?? insightError!,
                    style: TextStyle(fontSize: 13, color: scheme.onSurface),
                  ),
                  if (data != null || insights != null) ...[
                    const SizedBox(height: 4),
                    Text(
                      'Dữ liệu lần tải trước, có thể chưa cập nhật.',
                      style: TextStyle(
                        fontSize: 12,
                        color: scheme.onSurfaceVariant,
                      ),
                    ),
                  ],
                  const SizedBox(height: 6),
                  TextButton(
                    style: TextButton.styleFrom(
                      minimumSize: const Size(48, 48),
                      padding: const EdgeInsets.symmetric(horizontal: 8),
                    ),
                    onPressed: refreshing ? null : load,
                    child: const Text('Thử lại'),
                  ),
                ],
              ),
            ),
          ],
          if (quizError != null) ...[
            const SizedBox(height: 10),
            Semantics(liveRegion: true, child: Notice(quizError!)),
          ],
        ],
      ),
    );
    final retention = insights?['retention'] as Map?;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (retention != null) ...[
          AppCard(
            child: RetentionSummary(
              data: retention,
              onEdit: () => navigate('/study-reminder'),
            ),
          ),
          const SizedBox(height: 12),
        ],
        reviewCard,
      ],
    );
  }
}
