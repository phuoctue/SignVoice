import '../../l10n/l10n.dart';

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
        label: Text(context.l10n.learnRetryReviewSchedule),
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
              context.l10n.learnTodaySReview,
              style: Theme.of(context).textTheme.titleLarge,
            ),
          ),
          const SizedBox(height: 8),
          if (loading)
            Center(
              child: CircularProgressIndicator(
                semanticsLabel: context.l10n.learnLoadingReviewSchedule,
              ),
            )
          else if (data != null) ...[
            if (data.total != null)
              Text(
                context.l10n.learnP0WordsAndSentencesDueAboutP1(
                  data.total!,
                  data.estimatedMinutes.toString(),
                ),
              )
            else
              Text(
                context.l10n.learnP0WordsDueSentenceCountUnavailable(
                  data.words!,
                ),
              ),
            const SizedBox(height: 8),
            if (data.stubborn > 0)
              Align(
                alignment: Alignment.centerLeft,
                child: Chip(
                  label: Text(
                    context.l10n.learnP0WordsNeedMoreReview(data.stubborn),
                  ),
                ),
              ),
            if (data.items.isEmpty || data.degraded)
              Semantics(liveRegion: true, child: Text(data.message)),
            if (data.degraded)
              TextButton(
                style: notebookButtonStyle,
                onPressed: load,
                child: Text(context.l10n.learnUpdateReviewSchedule),
              ),
            const SizedBox(height: 8),
            FilledButton(
              style: notebookButtonStyle,
              key: const ValueKey('today-queue-start'),
              onPressed: data.items.isEmpty ? null : () => open(false),
              child: Text(context.l10n.learnChooseReviewSession),
            ),
          ],
          const SizedBox(height: 8),
          OutlinedButton.icon(
            style: notebookButtonStyle,
            onPressed: () => open(true),
            icon: const Icon(Icons.book_outlined),
            label: Text(context.l10n.learnMistakesNotebook),
          ),
        ],
      ),
    );
  }
}
