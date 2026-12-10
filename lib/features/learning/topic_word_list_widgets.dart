import '../../l10n/l10n.dart';

import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../core/theme.dart';
import '../../widgets/ui.dart';
import 'topic_hierarchy.dart';

/// Theme-aware semantic palette matching dark & light WCAG AA contrast.
Color stageToneColor(BuildContext context, WordDisplayStage stage) {
  final dark = Theme.of(context).brightness == Brightness.dark;
  return switch (stage) {
    WordDisplayStage.unseen =>
      dark ? const Color(0xFF94A3B8) : const Color(0xFF475569),
    WordDisplayStage.learning =>
      dark ? const Color(0xFF93C5FD) : AppColors.blue,
    WordDisplayStage.remembered =>
      dark ? const Color(0xFF5EEAD4) : const Color(0xFF0F766E),
    WordDisplayStage.review =>
      dark ? const Color(0xFFFCD34D) : const Color(0xFFB45309),
  };
}

IconData stageToneIcon(WordDisplayStage stage) => switch (stage) {
  WordDisplayStage.unseen => Icons.radio_button_unchecked,
  WordDisplayStage.learning => Icons.menu_book_outlined,
  WordDisplayStage.remembered => Icons.check_circle_outline,
  WordDisplayStage.review => Icons.schedule_outlined,
};

Color difficultyToneColor(BuildContext context, TopicDifficulty difficulty) {
  final dark = Theme.of(context).brightness == Brightness.dark;
  return switch (difficulty) {
    TopicDifficulty.basic =>
      dark ? const Color(0xFF5EEAD4) : const Color(0xFF0F766E),
    TopicDifficulty.intermediate =>
      dark ? const Color(0xFF93C5FD) : AppColors.blue,
    TopicDifficulty.advanced =>
      dark ? const Color(0xFFC4B5FD) : AppColors.purple,
  };
}

class TopicProgressRing extends StatelessWidget {
  const TopicProgressRing({
    super.key,
    required this.fraction,
    required this.semanticsLabel,
    this.size = 56,
    this.strokeWidth = 5,
  });

  final double fraction;
  final String semanticsLabel;
  final double size;
  final double strokeWidth;

  @override
  Widget build(BuildContext context) {
    final clamped = fraction.clamp(0.0, 1.0);
    final percent = (clamped * 100).round();
    final scheme = Theme.of(context).colorScheme;
    final fg = clamped >= 1
        ? stageToneColor(context, WordDisplayStage.remembered)
        : scheme.primary;
    final bg = scheme.outlineVariant.withValues(alpha: .45);

    return Semantics(
      label: semanticsLabel,
      child: ExcludeSemantics(
        child: SizedBox(
          width: size,
          height: size,
          child: CustomPaint(
            painter: _RingPainter(
              fraction: clamped,
              color: fg,
              trackColor: bg,
              strokeWidth: strokeWidth,
            ),
            child: Center(
              child: FittedBox(
                fit: BoxFit.scaleDown,
                child: Padding(
                  padding: const EdgeInsets.all(6),
                  child: Text(
                    '$percent%',
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w800,
                      color: scheme.onSurface,
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _RingPainter extends CustomPainter {
  const _RingPainter({
    required this.fraction,
    required this.color,
    required this.trackColor,
    required this.strokeWidth,
  });

  final double fraction;
  final Color color;
  final Color trackColor;
  final double strokeWidth;

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final radius = (math.min(size.width, size.height) - strokeWidth) / 2;
    final trackPaint = Paint()
      ..color = trackColor
      ..style = PaintingStyle.stroke
      ..strokeWidth = strokeWidth;
    canvas.drawCircle(center, radius, trackPaint);
    if (fraction <= 0) return;
    final arcPaint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = strokeWidth
      ..strokeCap = StrokeCap.round;
    canvas.drawArc(
      Rect.fromCircle(center: center, radius: radius),
      -math.pi / 2,
      2 * math.pi * fraction,
      false,
      arcPaint,
    );
  }

  @override
  bool shouldRepaint(_RingPainter oldDelegate) =>
      oldDelegate.fraction != fraction ||
      oldDelegate.color != color ||
      oldDelegate.trackColor != trackColor ||
      oldDelegate.strokeWidth != strokeWidth;
}

class TopicMultiProgressBar extends StatelessWidget {
  const TopicMultiProgressBar({
    super.key,
    required this.total,
    required this.remembered,
    this.review = 0,
    this.inProgress = 0,
    this.height = 8,
  });

  final int total;
  final int remembered;
  final int review;
  final int inProgress;
  final double height;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final safeTotal = math.max(1, total);
    final rem = remembered.clamp(0, safeTotal);
    final rev = review.clamp(0, safeTotal - rem);
    final prog = inProgress.clamp(0, safeTotal - rem - rev);
    final rest = math.max(0, safeTotal - rem - rev - prog);

    return ExcludeSemantics(
      child: ClipRRect(
        borderRadius: BorderRadius.circular(height),
        child: SizedBox(
          height: height,
          child: ColoredBox(
            color: scheme.outlineVariant.withValues(alpha: .4),
            child: total <= 0
                ? const SizedBox.expand()
                : Row(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      if (rem > 0)
                        Expanded(
                          flex: rem,
                          child: ColoredBox(
                            color: stageToneColor(
                              context,
                              WordDisplayStage.remembered,
                            ),
                            child: const SizedBox.expand(),
                          ),
                        ),
                      if (rev > 0)
                        Expanded(
                          flex: rev,
                          child: ColoredBox(
                            color: stageToneColor(
                              context,
                              WordDisplayStage.review,
                            ),
                            child: const SizedBox.expand(),
                          ),
                        ),
                      if (prog > 0)
                        Expanded(
                          flex: prog,
                          child: ColoredBox(
                            color: stageToneColor(
                              context,
                              WordDisplayStage.learning,
                            ),
                            child: const SizedBox.expand(),
                          ),
                        ),
                      if (rest > 0)
                        Expanded(flex: rest, child: const SizedBox.expand()),
                    ],
                  ),
          ),
        ),
      ),
    );
  }
}

class TopicStatusChip extends StatelessWidget {
  const TopicStatusChip(this.stage, {super.key, this.labelOverride});

  final WordDisplayStage stage;
  final String? labelOverride;

  @override
  Widget build(BuildContext context) {
    final color = stageToneColor(context, stage);
    final dark = Theme.of(context).brightness == Brightness.dark;
    final label = labelOverride ?? displayStageLabels(context)[stage]!;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: dark ? .16 : .12),
        borderRadius: BorderRadius.circular(24),
        border: Border.all(
          color: color.withValues(
            alpha: stage == WordDisplayStage.unseen ? .45 : .32,
          ),
        ),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          ExcludeSemantics(
            child: Icon(stageToneIcon(stage), size: 14, color: color),
          ),
          const SizedBox(width: 5),
          Flexible(
            child: Text(
              label,
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w700,
                color: color,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class TopicDifficultyBadge extends StatelessWidget {
  const TopicDifficultyBadge(this.difficulty, {super.key});

  final TopicDifficulty difficulty;

  @override
  Widget build(BuildContext context) {
    final color = difficultyToneColor(context, difficulty);
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: color.withValues(alpha: dark ? .16 : .12),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(
        difficultyLabel(difficulty, context: context),
        style: TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w700,
          color: color,
        ),
      ),
    );
  }
}

class TopicBreadcrumbBar extends StatelessWidget {
  const TopicBreadcrumbBar({
    super.key,
    required this.onOpenDictionary,
    this.parentName,
    this.onOpenParent,
    this.currentLabel,
    this.positionLabel,
    this.prevName,
    this.onPrev,
    this.nextName,
    this.onNext,
  });

  final VoidCallback onOpenDictionary;
  final String? parentName;
  final VoidCallback? onOpenParent;
  final String? currentLabel;
  final String? positionLabel;
  final String? prevName;
  final VoidCallback? onPrev;
  final String? nextName;
  final VoidCallback? onNext;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final linkStyle = TextButton.styleFrom(
      textStyle: const TextStyle(fontSize: 12),
      minimumSize: const Size(48, 48),
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 8),
      tapTargetSize: MaterialTapTargetSize.padded,
      visualDensity: VisualDensity.standard,
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Wrap(
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 2,
          runSpacing: 2,
          children: [
            Semantics(
              button: true,
              label: context.l10n.learnBackToDictionaryTopics,
              child: TextButton(
                style: linkStyle,
                onPressed: onOpenDictionary,
                child: Text(context.l10n.learnDictionary),
              ),
            ),
            if (parentName != null) ...[
              Icon(
                Icons.chevron_right,
                size: 16,
                color: scheme.onSurfaceVariant,
              ),
              if (onOpenParent != null)
                Semantics(
                  button: true,
                  label: context.l10n.learnOpenTopicGroupP0(parentName!),
                  child: TextButton(
                    style: linkStyle,
                    onPressed: onOpenParent,
                    child: Text(parentName!),
                  ),
                )
              else
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  child: Text(
                    parentName!,
                    style: TextStyle(
                      fontWeight: FontWeight.w700,
                      color: scheme.onSurface,
                    ),
                  ),
                ),
            ],
            if (currentLabel != null && currentLabel!.isNotEmpty) ...[
              Icon(
                Icons.chevron_right,
                size: 16,
                color: scheme.onSurfaceVariant,
              ),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 4),
                child: Text(
                  currentLabel!,
                  style: TextStyle(
                    fontWeight: FontWeight.w700,
                    color: scheme.onSurface,
                  ),
                ),
              ),
            ],
          ],
        ),
        if (positionLabel != null || onPrev != null || onNext != null)
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Wrap(
              spacing: 8,
              runSpacing: 6,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                if (positionLabel != null)
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 5,
                    ),
                    decoration: BoxDecoration(
                      color: scheme.primary.withValues(alpha: .14),
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(
                        color: scheme.primary.withValues(alpha: .35),
                      ),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(
                          Icons.layers_outlined,
                          size: 14,
                          color: scheme.primary,
                        ),
                        const SizedBox(width: 5),
                        Text(
                          positionLabel!,
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            color: scheme.primary,
                          ),
                        ),
                      ],
                    ),
                  ),
                if (onPrev != null)
                  Semantics(
                    button: true,
                    label: prevName != null
                        ? context.l10n.learnPreviousTopicP0(prevName!)
                        : context.l10n.learnPreviousTopic,
                    child: OutlinedButton.icon(
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size(48, 48),
                        padding: const EdgeInsets.symmetric(horizontal: 12),
                      ),
                      onPressed: onPrev,
                      icon: const Icon(Icons.chevron_left, size: 18),
                      label: Text(context.l10n.learnPrevious),
                    ),
                  ),
                if (onNext != null)
                  Semantics(
                    button: true,
                    label: nextName != null
                        ? context.l10n.learnNextTopicP0(nextName!)
                        : context.l10n.learnNextTopic,
                    child: OutlinedButton(
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size(48, 48),
                        padding: const EdgeInsets.symmetric(horizontal: 12),
                      ),
                      onPressed: onNext,
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(context.l10n.learnNextVariant2),
                          SizedBox(width: 4),
                          Icon(Icons.chevron_right, size: 18),
                        ],
                      ),
                    ),
                  ),
              ],
            ),
          ),
      ],
    );
  }
}

class TopicStageLegendPanel extends StatelessWidget {
  const TopicStageLegendPanel({
    super.key,
    required this.expanded,
    required this.onToggle,
    this.explanation,
  });

  final Widget? explanation;
  final bool expanded;
  final VoidCallback onToggle;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Semantics(
          button: true,
          expanded: expanded,
          label: context.l10n.learnLearningWordStatusLegend,
          child: TextButton.icon(
            key: const ValueKey('topic-stage-legend-toggle'),
            style: TextButton.styleFrom(
              minimumSize: const Size(48, 48),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(24),
              ),
            ),
            onPressed: onToggle,
            icon: const Icon(Icons.info_outline, size: 18),
            label: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Flexible(
                  child: Text(
                    context.l10n.learnStatusLegend,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                const SizedBox(width: 4),
                Icon(
                  expanded ? Icons.expand_less : Icons.expand_more,
                  size: 18,
                ),
              ],
            ),
          ),
        ),
        if (expanded) ...[
          const SizedBox(height: 10),
          Container(
            key: const ValueKey('topic-stage-legend-panel'),
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: scheme.surfaceContainerLow,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: scheme.outlineVariant),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (explanation != null) ...[
                  explanation!,
                  const SizedBox(height: 12),
                ],
                for (var i = 0; i < stageLegendItems(context).length; i++) ...[
                  if (i > 0) const SizedBox(height: 10),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      TopicStatusChip(stageLegendItems(context)[i].stage),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          stageLegendItems(context)[i].description,
                          style: TextStyle(
                            fontSize: 13,
                            height: 1.45,
                            color: scheme.onSurfaceVariant,
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ],
            ),
          ),
        ],
      ],
    );
  }
}

class TopicReviewEmptyState extends StatelessWidget {
  const TopicReviewEmptyState({
    super.key,
    required this.rememberedCount,
    required this.onContinueLearning,
    required this.onViewAllWords,
  });

  final int rememberedCount;
  final VoidCallback onContinueLearning;
  final VoidCallback onViewAllWords;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final reviewTone = stageToneColor(context, WordDisplayStage.review);
    final steps = [
      (number: '1', label: context.l10n.learnStudyPractise),
      (number: '2', label: context.l10n.learnReachRemembered),
      (number: '3', label: context.l10n.learnAutomaticReviewReminders),
    ];
    final body = rememberedCount > 0
        ? context.l10n.learnYouRememberedP0WordsAndNoneAre(rememberedCount)
        : context.l10n.learnWordsAppearHereAutomaticallyAFewDays;

    return AppCard(
      key: const ValueKey('topic-review-empty'),
      padding: const EdgeInsets.all(18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Center(
            child: Container(
              width: 52,
              height: 52,
              decoration: BoxDecoration(
                color: reviewTone.withValues(alpha: .14),
                shape: BoxShape.circle,
              ),
              child: Icon(
                Icons.event_available_outlined,
                color: reviewTone,
                size: 28,
              ),
            ),
          ),
          const SizedBox(height: 12),
          Heading(
            context.l10n.learnNoWordsLeftInThisSection,
            size: 18,
            center: true,
          ),
          const SizedBox(height: 6),
          BodyText(body, center: true),
          const SizedBox(height: 16),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: scheme.surfaceContainerLow,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: scheme.outlineVariant),
            ),
            child: Wrap(
              alignment: WrapAlignment.spaceEvenly,
              spacing: 10,
              runSpacing: 10,
              children: [
                for (final step in steps)
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      CircleAvatar(
                        radius: 12,
                        backgroundColor: scheme.primary.withValues(alpha: .16),
                        child: Text(
                          step.number,
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w800,
                            color: scheme.primary,
                          ),
                        ),
                      ),
                      const SizedBox(width: 6),
                      Text(
                        step.label,
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                          color: scheme.onSurface,
                        ),
                      ),
                    ],
                  ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          Wrap(
            spacing: 10,
            runSpacing: 10,
            alignment: WrapAlignment.center,
            children: [
              FilledButton.icon(
                style: FilledButton.styleFrom(
                  minimumSize: const Size(48, 48),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 16,
                    vertical: 12,
                  ),
                ),
                onPressed: onContinueLearning,
                icon: const Icon(Icons.play_arrow_rounded),
                label: Text(context.l10n.learnContinueWithNewWords),
              ),
              OutlinedButton.icon(
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(48, 48),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 16,
                    vertical: 12,
                  ),
                ),
                onPressed: onViewAllWords,
                icon: const Icon(Icons.list_alt_outlined),
                label: Text(context.l10n.learnViewAllWords),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class TopicChildOrderBadge extends StatelessWidget {
  const TopicChildOrderBadge({
    super.key,
    required this.orderIndex,
    required this.completed,
  });

  final int orderIndex;
  final bool completed;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final doneColor = stageToneColor(context, WordDisplayStage.remembered);
    return ExcludeSemantics(
      child: Container(
        width: 44,
        height: 44,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: completed
                ? [doneColor.withValues(alpha: .16), scheme.surfaceContainerLow]
                : [scheme.primaryContainer, scheme.surfaceContainerHigh],
          ),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: completed
                ? doneColor.withValues(alpha: .5)
                : scheme.outlineVariant,
          ),
        ),
        child: completed
            ? Icon(Icons.check_circle_outline, color: doneColor, size: 22)
            : Text(
                orderIndex.toString().padLeft(2, '0'),
                style: TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w800,
                  color: scheme.onSurface,
                ),
              ),
      ),
    );
  }
}
