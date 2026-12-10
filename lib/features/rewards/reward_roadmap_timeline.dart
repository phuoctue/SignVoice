import '../../l10n/l10n.dart';

import 'package:flutter/material.dart';

import 'reward_visual.dart';

/// Horizontal-scroll-free vertical timeline for the one-year streak roadmap.
/// Milestones are grouped into collapsible range sections; the next milestone
/// node is auto-expanded and sections beyond the next 2 milestones start
/// collapsed so long roadmaps stay compact and scannable on 360dp phones.
class RewardRoadmapTimeline extends StatefulWidget {
  const RewardRoadmapTimeline({
    super.key,
    required this.days,
    required this.milestones,
    required this.catalog,
    this.nextThreshold = 0,
  });

  final int days;
  final List<int> milestones;
  final List<Map> catalog;
  final int nextThreshold;

  @override
  State<RewardRoadmapTimeline> createState() => _RewardRoadmapTimelineState();
}

class _RoadmapBucket {
  const _RoadmapBucket({
    required this.id,
    required this.label,
    required this.milestones,
  });
  final String id;
  final String label;
  final List<int> milestones;
}

class _RewardRoadmapTimelineState extends State<RewardRoadmapTimeline> {
  final Set<String> _expandedSections = {};
  final Set<int> _expandedNodes = {};
  bool _initialized = false;

  int? get _nextMilestone {
    if (widget.nextThreshold > 0 &&
        widget.milestones.contains(widget.nextThreshold)) {
      return widget.nextThreshold;
    }
    for (final m in widget.milestones) {
      if (m > widget.days) return m;
    }
    return null;
  }

  List<_RoadmapBucket> _buildBuckets() {
    final g1 = <int>[];
    final g2 = <int>[];
    final g3 = <int>[];
    final g4 = <int>[];
    for (final m in widget.milestones) {
      if (m <= 30) {
        g1.add(m);
      } else if (m <= 150) {
        g2.add(m);
      } else if (m <= 365) {
        g3.add(m);
      } else {
        g4.add(m);
      }
    }
    String rangeText(List<int> list) => list.length == 1
        ? context.l10n.learnP0Days(list.first)
        : context.l10n.restP0P1Days(list.first, list.last);

    return [
      if (g1.isNotEmpty)
        _RoadmapBucket(
          id: 'early',
          label: context.l10n.restGettingStartedP0(rangeText(g1)),
          milestones: g1,
        ),
      if (g2.isNotEmpty)
        _RoadmapBucket(
          id: 'steady',
          label: context.l10n.restPerseveranceP0(rangeText(g2)),
          milestones: g2,
        ),
      if (g3.isNotEmpty)
        _RoadmapBucket(
          id: 'master',
          label: context.l10n.restAchievementP0(rangeText(g3)),
          milestones: g3,
        ),
      if (g4.isNotEmpty)
        _RoadmapBucket(
          id: 'beyond',
          label: context.l10n.restBeyondAYearP0(rangeText(g4)),
          milestones: g4,
        ),
    ];
  }

  void _initDefaults(List<_RoadmapBucket> buckets) {
    if (_initialized) return;
    _initialized = true;
    final next = _nextMilestone;
    if (next != null) {
      _expandedNodes.add(next);
    }
    final nextIndex = next == null ? -1 : widget.milestones.indexOf(next);
    final activeWindow = <int>{
      if (nextIndex >= 0) widget.milestones[nextIndex],
      if (nextIndex >= 0 && nextIndex + 1 < widget.milestones.length)
        widget.milestones[nextIndex + 1],
    };
    if (buckets.length == 1) {
      _expandedSections.add(buckets.first.id);
      return;
    }
    if (activeWindow.isEmpty && buckets.isNotEmpty) {
      _expandedSections.add(buckets.last.id);
      return;
    }
    for (final bucket in buckets) {
      if (bucket.milestones.any(activeWindow.contains)) {
        _expandedSections.add(bucket.id);
      }
    }
  }

  @override
  void didUpdateWidget(covariant RewardRoadmapTimeline oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.days != widget.days ||
        oldWidget.nextThreshold != widget.nextThreshold ||
        oldWidget.milestones.length != widget.milestones.length) {
      _initialized = false;
      _expandedSections.clear();
      _expandedNodes.clear();
    }
  }

  List<Map> _itemsFor(int milestone) => widget.catalog
      .where(
        (r) =>
            ((r['criteria'] as Map?)?['threshold'] as num?)?.toInt() ==
            milestone,
      )
      .toList();

  @override
  Widget build(BuildContext context) {
    final buckets = _buildBuckets();
    _initDefaults(buckets);
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final completedTotal = widget.milestones
        .where((m) => m <= widget.days)
        .length;
    final next = _nextMilestone;

    return Column(
      key: const Key('rewards-roadmap-timeline'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                context.l10n.restAYearOfLearning,
                style: theme.textTheme.titleMedium?.copyWith(
                  fontWeight: FontWeight.w800,
                ),
              ),
            ),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
              decoration: BoxDecoration(
                color: scheme.surfaceContainerHighest.withValues(alpha: .6),
                borderRadius: BorderRadius.circular(999),
              ),
              child: Text(
                context.l10n.restP0P1Milestones(
                  completedTotal,
                  widget.milestones.length,
                ),
                style: theme.textTheme.labelMedium?.copyWith(
                  fontWeight: FontWeight.w700,
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),
        for (final bucket in buckets) ...[
          _buildSection(context, bucket, next),
          const SizedBox(height: 10),
        ],
      ],
    );
  }

  Widget _buildSection(
    BuildContext context,
    _RoadmapBucket bucket,
    int? nextMilestone,
  ) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final expanded = _expandedSections.contains(bucket.id);
    final doneCount = bucket.milestones.where((m) => m <= widget.days).length;
    final allDone = doneCount == bucket.milestones.length;
    final hasNext =
        nextMilestone != null && bucket.milestones.contains(nextMilestone);

    return Material(
      key: ValueKey('roadmap-section-${bucket.id}'),
      color: scheme.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
        side: BorderSide(
          color: hasNext
              ? scheme.primary.withValues(alpha: .4)
              : scheme.outlineVariant,
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(
            button: true,
            expanded: expanded,
            label: context.l10n.restP0ReachedP1OfP2Milestones(
              bucket.label,
              doneCount,
              bucket.milestones.length,
            ),
            child: InkWell(
              key: ValueKey('roadmap-section-toggle-${bucket.id}'),
              onTap: () => setState(() {
                if (expanded) {
                  _expandedSections.remove(bucket.id);
                } else {
                  _expandedSections.add(bucket.id);
                }
              }),
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 52),
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 10,
                  ),
                  child: Row(
                    children: [
                      Icon(
                        allDone
                            ? Icons.check_circle_rounded
                            : hasNext
                            ? Icons.flag_circle_rounded
                            : Icons.timeline_rounded,
                        size: 20,
                        color: allDone
                            ? const Color(0xff16a34a)
                            : hasNext
                            ? scheme.primary
                            : scheme.onSurfaceVariant,
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              bucket.label,
                              style: theme.textTheme.titleSmall?.copyWith(
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            Text(
                              allDone
                                  ? context.l10n.restCompletedP0P1Milestones(
                                      doneCount,
                                      bucket.milestones.length,
                                    )
                                  : context.l10n.restP0P1MilestonesUnlocked(
                                      doneCount,
                                      bucket.milestones.length,
                                    ),
                              style: theme.textTheme.bodySmall?.copyWith(
                                color: scheme.onSurfaceVariant,
                              ),
                            ),
                          ],
                        ),
                      ),
                      Icon(
                        expanded ? Icons.expand_less : Icons.expand_more,
                        color: scheme.onSurfaceVariant,
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
          if (expanded)
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 2, 12, 12),
              child: Column(
                children: [
                  for (var i = 0; i < bucket.milestones.length; i++)
                    _buildMilestoneNode(
                      context,
                      milestone: bucket.milestones[i],
                      previousMilestone: i > 0
                          ? bucket.milestones[i - 1]
                          : _previousOverall(bucket.milestones[i]),
                      isFirst: i == 0,
                      isLast: i == bucket.milestones.length - 1,
                      isNext: bucket.milestones[i] == nextMilestone,
                    ),
                ],
              ),
            ),
        ],
      ),
    );
  }

  int _previousOverall(int milestone) {
    final idx = widget.milestones.indexOf(milestone);
    return idx > 0 ? widget.milestones[idx - 1] : 0;
  }

  Widget _buildMilestoneNode(
    BuildContext context, {
    required int milestone,
    required int previousMilestone,
    required bool isFirst,
    required bool isLast,
    required bool isNext,
  }) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final dark = theme.brightness == Brightness.dark;
    final done = milestone <= widget.days;
    final locked = !done && !isNext;
    final expanded = _expandedNodes.contains(milestone);
    final items = _itemsFor(milestone);
    final title = milestone == 365
        ? context.l10n.rest1Year365Days
        : context.l10n.learnP0Days(milestone);
    final remaining = (milestone - widget.days).clamp(0, milestone);
    final span = (milestone - previousMilestone).clamp(1, milestone);
    final progress = isNext
        ? ((widget.days - previousMilestone) / span).clamp(0.0, 1.0)
        : (done ? 1.0 : 0.0);

    final doneColor = dark ? const Color(0xff4ade80) : const Color(0xff16a34a);
    final lineAboveColor = done || isNext
        ? (done ? doneColor : scheme.primary)
        : scheme.outlineVariant;
    final lineBelowColor = done ? doneColor : scheme.outlineVariant;

    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SizedBox(
            width: 28,
            child: Column(
              children: [
                Container(
                  width: 2,
                  height: 16,
                  color: isFirst ? Colors.transparent : lineAboveColor,
                ),
                _TimelineDot(done: done, isNext: isNext, doneColor: doneColor),
                Expanded(
                  child: Container(
                    width: 2,
                    color: isLast ? Colors.transparent : lineBelowColor,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Padding(
              padding: EdgeInsets.only(bottom: isLast ? 0 : 8),
              child: Material(
                key: ValueKey('roadmap-node-$milestone'),
                color: isNext
                    ? scheme.primaryContainer.withValues(
                        alpha: dark ? .28 : .42,
                      )
                    : done
                    ? doneColor.withValues(alpha: dark ? .08 : .06)
                    : scheme.surfaceContainerHighest.withValues(
                        alpha: dark ? .24 : .45,
                      ),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(14),
                  side: BorderSide(
                    color: isNext
                        ? scheme.primary.withValues(alpha: .55)
                        : done
                        ? doneColor.withValues(alpha: .35)
                        : scheme.outlineVariant.withValues(alpha: .7),
                  ),
                ),
                clipBehavior: Clip.antiAlias,
                child: Semantics(
                  button: true,
                  expanded: expanded,
                  label: context.l10n.restP0P1P2Rewards(
                    title,
                    done
                        ? context.l10n.restAchieved
                        : isNext
                        ? context.l10n.restNextMilestoneInP0Days(remaining)
                        : context.l10n.restLocked,
                    items.length,
                  ),
                  child: InkWell(
                    key: ValueKey('roadmap-node-toggle-$milestone'),
                    onTap: () => setState(() {
                      if (expanded) {
                        _expandedNodes.remove(milestone);
                      } else {
                        _expandedNodes.add(milestone);
                      }
                    }),
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(12, 10, 10, 10),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Wrap(
                                  crossAxisAlignment: WrapCrossAlignment.center,
                                  spacing: 8,
                                  runSpacing: 4,
                                  children: [
                                    Text(
                                      title,
                                      style: theme.textTheme.titleSmall
                                          ?.copyWith(
                                            fontWeight: FontWeight.w700,
                                            color: locked
                                                ? scheme.onSurface.withValues(
                                                    alpha: .75,
                                                  )
                                                : scheme.onSurface,
                                          ),
                                    ),
                                    if (done)
                                      _NodeStatusPill(
                                        text: context.l10n.restAchieved,
                                        color: doneColor,
                                      )
                                    else if (isNext)
                                      _NodeStatusPill(
                                        text: context.l10n.restP0DaysToGo(
                                          remaining,
                                        ),
                                        color: scheme.primary,
                                      ),
                                  ],
                                ),
                              ),
                              Icon(
                                expanded
                                    ? Icons.expand_less
                                    : Icons.expand_more,
                                size: 20,
                                color: scheme.onSurfaceVariant,
                              ),
                            ],
                          ),
                          if (isNext) ...[
                            const SizedBox(height: 8),
                            ClipRRect(
                              borderRadius: BorderRadius.circular(999),
                              child: LinearProgressIndicator(
                                value: progress,
                                minHeight: 6,
                                backgroundColor: scheme.surface.withValues(
                                  alpha: .7,
                                ),
                                semanticsLabel: context.l10n
                                    .restMilestoneProgressP0(title),
                              ),
                            ),
                          ],
                          if (items.isNotEmpty) ...[
                            const SizedBox(height: 8),
                            if (!expanded)
                              _CollapsedThumbnails(items: items, dimmed: locked)
                            else
                              _ExpandedRewardList(items: items, dimmed: locked),
                          ],
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _TimelineDot extends StatelessWidget {
  const _TimelineDot({
    required this.done,
    required this.isNext,
    required this.doneColor,
  });

  final bool done;
  final bool isNext;
  final Color doneColor;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    if (done) {
      return Container(
        width: 22,
        height: 22,
        decoration: BoxDecoration(shape: BoxShape.circle, color: doneColor),
        child: const Icon(Icons.check_rounded, size: 14, color: Colors.white),
      );
    }
    if (isNext) {
      return Container(
        width: 24,
        height: 24,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: scheme.primary.withValues(alpha: .18),
          border: Border.all(color: scheme.primary, width: 2),
        ),
        alignment: Alignment.center,
        child: Container(
          width: 9,
          height: 9,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: scheme.primary,
          ),
        ),
      );
    }
    return Container(
      width: 20,
      height: 20,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: scheme.surfaceContainerHighest,
        border: Border.all(color: scheme.outlineVariant, width: 1.5),
      ),
      child: Icon(
        Icons.lock_outline,
        size: 11,
        color: scheme.onSurfaceVariant.withValues(alpha: .7),
      ),
    );
  }
}

class _NodeStatusPill extends StatelessWidget {
  const _NodeStatusPill({required this.text, required this.color});
  final String text;
  final Color color;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
    decoration: BoxDecoration(
      color: color.withValues(alpha: .15),
      borderRadius: BorderRadius.circular(999),
    ),
    child: Text(
      text,
      style: Theme.of(context).textTheme.labelSmall
          ?.copyWith(color: color, fontWeight: FontWeight.w700),
    ),
  );
}

class _CollapsedThumbnails extends StatelessWidget {
  const _CollapsedThumbnails({required this.items, required this.dimmed});
  final List<Map> items;
  final bool dimmed;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final visible = items.take(4).toList();
    final extra = items.length - visible.length;
    return Wrap(
      spacing: 6,
      runSpacing: 6,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        for (final item in visible)
          Opacity(
            opacity: dimmed ? .58 : 1,
            child: Container(
              width: 34,
              height: 34,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: scheme.surface.withValues(alpha: .85),
                borderRadius: BorderRadius.circular(9),
                border: Border.all(
                  color: scheme.outlineVariant.withValues(alpha: .6),
                ),
              ),
              child: RewardVisual(item: item, size: 26),
            ),
          ),
        if (extra > 0)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
            decoration: BoxDecoration(
              color: scheme.surfaceContainerHighest,
              borderRadius: BorderRadius.circular(9),
            ),
            child: Text(
              '+$extra',
              style: Theme.of(context).textTheme.labelMedium?.copyWith(
                fontWeight: FontWeight.w700,
                color: scheme.onSurfaceVariant,
              ),
            ),
          ),
      ],
    );
  }
}

class _ExpandedRewardList extends StatelessWidget {
  const _ExpandedRewardList({required this.items, required this.dimmed});
  final List<Map> items;
  final bool dimmed;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (var i = 0; i < items.length; i++)
          Padding(
            padding: EdgeInsets.only(top: i == 0 ? 0 : 6),
            child: Opacity(
              opacity: dimmed ? .72 : 1,
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.center,
                children: [
                  Container(
                    width: 34,
                    height: 34,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: scheme.surface.withValues(alpha: .9),
                      borderRadius: BorderRadius.circular(9),
                    ),
                    child: RewardVisual(item: items[i], size: 28),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          context.l10n.learnP0(
                            items[i]['name'] ?? context.l10n.rewards,
                          ),
                          style: theme.textTheme.bodyMedium?.copyWith(
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        Wrap(
                          spacing: 6,
                          runSpacing: 2,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            if (rewardKindLabel(context, items[i]['kind'])
                                case final kind?)
                              Text(
                                kind,
                                style: theme.textTheme.bodySmall?.copyWith(
                                  color: scheme.onSurfaceVariant,
                                ),
                              ),
                            if (items[i]['tier'] != null)
                              RewardTierChip(
                                tier: items[i]['tier'],
                                compact: true,
                              ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
      ],
    );
  }
}
