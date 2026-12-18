import '../../l10n/l10n.dart';

import 'package:flutter/material.dart';

import '../../services/learning/learning_service.dart';
import '../../widgets/ui.dart';
import 'learning_notebook_models.dart';
import 'notebook_widgets.dart';
import 'today_review_screen.dart';

class TodayQueueCard extends StatefulWidget {
  const TodayQueueCard({
    super.key,
    required this.service,
    this.enabled = true,
    this.onAvailabilityChanged,
    this.onDueCountChanged,
  });
  final LearningService service;
  final bool enabled;
  final ValueChanged<bool>? onAvailabilityChanged;
  final ValueChanged<int?>? onDueCountChanged;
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
      widget.onDueCountChanged?.call(value.degraded ? null : value.total);
    } catch (_) {
      if (mounted && ticket == request) {
        setState(() => failed = true);
        widget.onAvailabilityChanged?.call(false);
        widget.onDueCountChanged?.call(null);
      }
    } finally {
      if (mounted && ticket == request) setState(() => loading = false);
    }
  }

  Future<void> open() async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => TodayReviewScreen(service: widget.service),
      ),
    );
    if (mounted && widget.enabled) await load();
  }

  Widget _buildDueChip(BuildContext context, ReviewQueue data) {
    final scheme = Theme.of(context).colorScheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final limitReached = data.isLimitReached;
    final caughtUp = !data.degraded && !limitReached && data.total == 0;
    final accent = caughtUp
        ? (dark ? const Color(0xFF5EEAD4) : const Color(0xFF0F766E))
        : limitReached
        ? (dark ? const Color(0xFFFCD34D) : const Color(0xFFB45309))
        : scheme.primary;
    final dueTotal = data.total;
    final label = limitReached
        ? context.l10n.learnDueDailyLimitChip(dueTotal ?? data.words!)
        : caughtUp
        ? context.l10n.learnDueSummaryZero
        : dueTotal != null
        ? (data.items.isNotEmpty
              ? context.l10n.learnDueSummaryChip(
                  dueTotal,
                  data.estimatedMinutes,
                )
              : context.l10n.learnDueCountChip(dueTotal))
        : context.l10n.learnDueWordsChip(data.words!);
    return Container(
      key: const ValueKey('today-queue-chip'),
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: accent.withValues(alpha: dark ? 0.16 : 0.11),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: accent.withValues(alpha: dark ? 0.42 : 0.3)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (caughtUp || limitReached) ...[
            ExcludeSemantics(
              child: Icon(
                limitReached
                    ? Icons.flag_outlined
                    : Icons.check_circle_outline,
                size: 14,
                color: accent,
              ),
            ),
            const SizedBox(width: 5),
          ],
          Flexible(
            child: Text(
              label,
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w700,
                color: accent,
              ),
            ),
          ),
        ],
      ),
    );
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
    final scheme = Theme.of(context).colorScheme;
    final data = queue;
    return AppCard(
      key: const ValueKey('today-queue-card'),
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 8,
            runSpacing: 6,
            children: [
              Semantics(
                header: true,
                child: Text(
                  context.l10n.learnTodaySReview,
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
              if (!loading && data != null) _buildDueChip(context, data),
            ],
          ),
          if (loading) ...[
            const SizedBox(height: 10),
            Center(
              child: SizedBox(
                width: 24,
                height: 24,
                child: CircularProgressIndicator(
                  strokeWidth: 2.5,
                  semanticsLabel: context.l10n.learnLoadingReviewSchedule,
                ),
              ),
            ),
          ] else if (data != null) ...[
            const SizedBox(height: 8),
            if (data.items.isEmpty || data.degraded)
              Semantics(
                liveRegion: true,
                child: Text(
                  data.message,
                  style: TextStyle(
                    fontSize: 13.5,
                    color: scheme.onSurfaceVariant,
                  ),
                ),
              )
            else if (data.total == null)
              Text(
                context.l10n.learnP0WordsDueSentenceCountUnavailable(
                  data.words!,
                ),
                style: TextStyle(
                  fontSize: 13.5,
                  color: scheme.onSurfaceVariant,
                ),
              )
            else if (data.stubborn > 0)
              Text(
                context.l10n.learnP0WordsNeedMoreReview(data.stubborn),
                style: TextStyle(
                  fontSize: 13.5,
                  fontWeight: FontWeight.w600,
                  color: scheme.onSurfaceVariant,
                ),
              )
            else
              Text(
                context.l10n.learnReadyForTodayReview,
                style: TextStyle(
                  fontSize: 13.5,
                  color: scheme.onSurfaceVariant,
                ),
              ),
            if (data.degraded) ...[
              const SizedBox(height: 6),
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton.icon(
                  style: notebookButtonStyle,
                  onPressed: load,
                  icon: const Icon(Icons.refresh, size: 18),
                  label: Text(context.l10n.learnUpdateReviewSchedule),
                ),
              ),
            ],
            if (data.items.isNotEmpty) ...[
              const SizedBox(height: 10),
              FilledButton(
                style: notebookButtonStyle,
                key: const ValueKey('today-queue-start'),
                onPressed: open,
                child: Text(context.l10n.learnChooseReviewSession),
              ),
            ],
          ],
        ],
      ),
    );
  }
}
