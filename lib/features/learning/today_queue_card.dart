import 'package:flutter/material.dart';

import '../../services/learning/learning_service.dart';
import '../../widgets/ui.dart';
import 'learning_notebook_models.dart';
import 'notebook_widgets.dart';
import 'today_review_screen.dart';
import 'mistakes_screen.dart';

class TodayQueueCard extends StatefulWidget {
  const TodayQueueCard({
    super.key,
    required this.service,
    this.enabled = true,
    this.onAvailabilityChanged,
  });
  final LearningService service;
  final bool enabled;
  final ValueChanged<bool>? onAvailabilityChanged;
  @override
  State<TodayQueueCard> createState() => _TodayQueueCardState();
}

class _TodayQueueCardState extends State<TodayQueueCard>
    with WidgetsBindingObserver {
  ReviewQueue? queue;
  bool loading = true, failed = false;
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
    super.dispose();
  }

  @override
  void didUpdateWidget(TodayQueueCard oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.service != widget.service ||
        oldWidget.enabled != widget.enabled) {
      request++;
      queue = null;
      if (widget.enabled) load();
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && widget.enabled) load();
  }

  Future<void> load() async {
    final ticket = ++request;
    setState(() {
      loading = true;
      failed = false;
      queue = null;
    });
    try {
      final value = await widget.service.reviewQueue();
      if (!mounted || ticket != request) return;
      setState(() {
        queue = value;
        failed = value.words == null || value.remaining == null;
      });
      widget.onAvailabilityChanged?.call(
        !value.degraded && value.total != null,
      );
    } catch (_) {
      if (mounted && ticket == request) {
        setState(() => failed = true);
        widget.onAvailabilityChanged?.call(false);
      }
    } finally {
      if (mounted && ticket == request) setState(() => loading = false);
    }
  }

  Future<void> open(bool notebook) async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => notebook
            ? MistakesScreen(service: widget.service)
            : TodayReviewScreen(service: widget.service),
      ),
    );
    if (mounted && widget.enabled) await load();
  }

  @override
  Widget build(BuildContext context) {
    if (!widget.enabled) return const SizedBox.shrink();
    if (failed) {
      return TextButton.icon(
        key: const ValueKey('today-queue-retry'),
        style: notebookButtonStyle,
        onPressed: load,
        icon: const Icon(Icons.refresh),
        label: const Text('Thử lại lịch ôn'),
      );
    }
    final data = queue;
    return AppCard(
      key: const ValueKey('today-queue-card'),
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(
            header: true,
            child: Text(
              'Ôn hôm nay',
              style: Theme.of(context).textTheme.titleLarge,
            ),
          ),
          const SizedBox(height: 8),
          if (loading)
            const Center(
              child: CircularProgressIndicator(
                semanticsLabel: 'Đang tải lịch ôn',
              ),
            )
          else if (data != null) ...[
            if (data.total != null)
              Text(
                '${data.total} từ và câu đến hạn · Khoảng ${data.estimatedMinutes} phút',
              )
            else
              Text('${data.words} từ đến hạn · Chưa cập nhật được số câu'),
            const SizedBox(height: 8),
            if (data.stubborn > 0)
              Align(
                alignment: Alignment.centerLeft,
                child: Chip(label: Text('${data.stubborn} từ cần ôn thêm')),
              ),
            if (data.items.isEmpty || data.degraded)
              Semantics(liveRegion: true, child: Text(data.message)),
            if (data.degraded)
              TextButton(
                style: notebookButtonStyle,
                onPressed: load,
                child: const Text('Cập nhật lịch ôn'),
              ),
            const SizedBox(height: 8),
            FilledButton(
              style: notebookButtonStyle,
              key: const ValueKey('today-queue-start'),
              onPressed: data.items.isEmpty ? null : () => open(false),
              child: const Text('Chọn lượt ôn'),
            ),
          ],
          const SizedBox(height: 8),
          OutlinedButton.icon(
            style: notebookButtonStyle,
            onPressed: () => open(true),
            icon: const Icon(Icons.book_outlined),
            label: const Text('Sổ lỗi'),
          ),
        ],
      ),
    );
  }
}
