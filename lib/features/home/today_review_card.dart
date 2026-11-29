import 'package:flutter/material.dart';

import '../../core/navigation.dart';
import '../../services/learning/learning_service.dart';
import '../../widgets/ui.dart';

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

  Widget goals() {
    final data = insights!;
    final today = data['today'] as Map? ?? {};
    final goals = data['goals'] as Map? ?? {};
    final activity = data['activity'] as List? ?? [];
    var streak = 0;
    // Today's empty day does not erase the streak held through yesterday.
    for (var i = activity.length - 1; i >= 0; i--) {
      final day = activity[i] as Map;
      if (count(day, 'learned') + count(day, 'reviewed') == 0) {
        if (i == activity.length - 1) continue;
        break;
      }
      streak++;
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SizedBox(height: 12),
        Text(
          streak == 0
              ? 'Mỗi lần học đều là một bước tiến.'
              : 'Chuỗi ngày học: $streak ngày${streak >= 30 ? ' gần nhất' : ''}',
        ),
        Text(
          'Mục tiêu hôm nay: ${count(today, 'newWords')}/${count(goals, 'newWords')} từ mới · '
          '${count(today, 'reviewed')}/${count(goals, 'reviewWords')} từ ôn',
        ),
        const Text('Học theo nhịp của bạn, từng chút một.'),
        TextButton(
          onPressed: () => navigate('/learn/insights'),
          child: const Text('Xem tiến độ và mục tiêu'),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final data = progress;
    final due = data == null ? 0 : count(data.summary, 'review');
    final firstDue = data == null || data.items.isEmpty
        ? null
        : data.items.first;
    final batch = firstDue == null
        ? 0
        : count(firstDue['summary'] as Map? ?? {}, 'review').clamp(0, 10);
    return AppCard(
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
            const Text('Đang tải lịch ôn…')
          else if (!widget.enabled ||
              (data != null && count(data.summary, 'total') == 0)) ...[
            const Text('Bắt đầu với vài ký hiệu quen thuộc.'),
            FilledButton(
              onPressed: () => navigate('/learn'),
              child: const Text('Bắt đầu học'),
            ),
          ] else if (data != null && due > 0) ...[
            Text('$due từ đến hạn ôn tập'),
            if (firstDue != null) ...[
              Text(
                'Bắt đầu với ${topic(firstDue)['name']}. Mỗi lượt tối đa 10 từ có học liệu.',
              ),
              FilledButton(
                onPressed: busy || loading ? null : () => review(firstDue),
                child: Text(busy ? 'Đang mở bài ôn…' : 'Ôn $batch từ'),
              ),
            ],
          ] else if (data != null) ...[
            const Text('Bạn đã ôn đủ lúc này!'),
            FilledButton(
              onPressed: () => navigate(
                continuation == null
                    ? '/learn'
                    : '/learn/topic/${topic(continuation!)['_id']}?study=1',
              ),
              child: Text(
                continuation == null
                    ? 'Khám phá chủ đề mới'
                    : 'Học tiếp: ${topic(continuation!)['name']}',
              ),
            ),
          ],
          if (insights != null) goals(),
          if (error != null || insightError != null) ...[
            Text(error ?? insightError!),
            if (data != null || insights != null)
              const Text('Dữ liệu lần tải trước, có thể chưa cập nhật.'),
            TextButton(
              onPressed: refreshing ? null : load,
              child: const Text('Thử lại'),
            ),
          ],
          if (quizError != null)
            Semantics(liveRegion: true, child: Text(quizError!)),
        ],
      ),
    );
  }
}
