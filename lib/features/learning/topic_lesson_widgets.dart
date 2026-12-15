import '../../l10n/l10n.dart';

import 'package:flutter/material.dart';

import '../../core/theme.dart';
import '../../services/learning/learning_service.dart';
import '../../widgets/ui.dart';
import 'learning_copy.dart';
import 'learning_widgets.dart';

/// Theme-aware tone colors with WCAG AA contrast on both light and dark cards.
Color lessonToneColor(BuildContext context, String tone) {
  final dark = Theme.of(context).brightness == Brightness.dark;
  return switch (tone) {
    'remembered' ||
    'pass' => dark ? const Color(0xFF4ADE80) : const Color(0xFF166534),
    'review' ||
    'retry' => dark ? const Color(0xFFFBBF24) : const Color(0xFF92400E),
    'seen' || 'info' => dark ? const Color(0xFF93C5FD) : AppColors.blue,
    'muted' => dark ? const Color(0xFF94A3B8) : const Color(0xFF475569),
    _ => Theme.of(context).colorScheme.primary,
  };
}

/// Compact header above the video showing lesson title, step and stage badges.
class LessonHeaderBar extends StatelessWidget {
  const LessonHeaderBar({
    super.key,
    required this.number,
    required this.total,
    required this.wordName,
    required this.stepLabel,
    required this.stepTone,
    required this.stageLabel,
    required this.stageTone,
    this.trailing,
  });

  final int number;
  final int total;
  final String wordName;
  final String stepLabel;
  final String stepTone;
  final String stageLabel;
  final String stageTone;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          header: true,
          child: Heading(
            context.l10n.learnLessonP0P1P2(number, total, wordName),
            size: 20,
          ),
        ),
        if (context.l10n.localeName == 'en')
          Text(context.l10n.learnVietnameseContent),
        const SizedBox(height: 6),
        Wrap(
          spacing: 8,
          runSpacing: 6,
          children: [
            _LessonStatusPill(
              text: stepLabel,
              color: lessonToneColor(context, stepTone),
            ),
            _LessonStatusPill(
              text: stageLabel,
              color: lessonToneColor(context, stageTone),
            ),
            ?trailing,
          ],
        ),
      ],
    );
  }
}

class _LessonStatusPill extends StatelessWidget {
  const _LessonStatusPill({required this.text, required this.color});

  final String text;
  final Color color;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: dark ? 0.16 : 0.11),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: color.withValues(alpha: dark ? 0.4 : 0.3)),
      ),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 12,
          fontWeight: FontWeight.w700,
          color: color,
        ),
      ),
    );
  }
}

/// Compact segmented control for switching between sample video and camera practice.
class LessonModeSwitch extends StatelessWidget {
  const LessonModeSwitch({
    super.key,
    required this.inCameraStep,
    required this.onChanged,
    this.enabled = true,
  });

  final bool inCameraStep;
  final ValueChanged<bool> onChanged;
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final textScale = MediaQuery.textScalerOf(context).scale(1);
    final stack = textScale >= 1.35;
    final trackColor = dark
        ? scheme.surfaceContainerHighest.withValues(alpha: 0.65)
        : scheme.surfaceContainerLow;

    Widget segment({
      required bool value,
      required Key buttonKey,
      required IconData icon,
      required String label,
      Key? labelKey,
    }) {
      final selected = inCameraStep == value;
      final fg = selected
          ? scheme.onPrimary
          : enabled
          ? scheme.onSurface
          : scheme.onSurfaceVariant.withValues(alpha: 0.6);
      final bg = selected
          ? (enabled ? scheme.primary : scheme.primary.withValues(alpha: 0.45))
          : Colors.transparent;
      final labelWidget = Text(
        label,
        key: labelKey,
        maxLines: stack ? 2 : 1,
        overflow: TextOverflow.ellipsis,
        textAlign: TextAlign.center,
        style: TextStyle(
          fontSize: 13,
          height: 1.2,
          fontWeight: FontWeight.w700,
          color: fg,
        ),
      );
      final content = ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 48),
        child: Padding(
          padding: EdgeInsets.symmetric(
            horizontal: stack ? 12 : 8,
            vertical: 8,
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, size: 17, color: fg),
              const SizedBox(width: 6),
              if (stack)
                Flexible(child: labelWidget)
              else
                Flexible(
                  child: FittedBox(fit: BoxFit.scaleDown, child: labelWidget),
                ),
            ],
          ),
        ),
      );
      final pill = Semantics(
        container: true,
        button: true,
        selected: selected,
        enabled: enabled,
        child: Material(
          key: buttonKey,
          color: bg,
          borderRadius: BorderRadius.circular(10),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: enabled && !selected ? () => onChanged(value) : null,
            child: content,
          ),
        ),
      );
      return stack ? pill : Expanded(child: pill);
    }

    return Container(
      key: const ValueKey('lesson-mode-control'),
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(
        color: trackColor,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: scheme.outlineVariant),
      ),
      child: stack
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                segment(
                  value: false,
                  buttonKey: const ValueKey('lesson-mode-video'),
                  icon: Icons.play_circle_outline_rounded,
                  label: context.l10n.learnReviewSampleVideo,
                  labelKey: const ValueKey('lesson-back-to-video'),
                ),
                const SizedBox(height: 4),
                segment(
                  value: true,
                  buttonKey: const ValueKey('lesson-mode-camera'),
                  icon: Icons.videocam_outlined,
                  label: context.l10n.learnCameraPractice,
                ),
              ],
            )
          : Row(
              children: [
                segment(
                  value: false,
                  buttonKey: const ValueKey('lesson-mode-video'),
                  icon: Icons.play_circle_outline_rounded,
                  label: context.l10n.learnReviewSampleVideo,
                  labelKey: const ValueKey('lesson-back-to-video'),
                ),
                const SizedBox(width: 4),
                segment(
                  value: true,
                  buttonKey: const ValueKey('lesson-mode-camera'),
                  icon: Icons.videocam_outlined,
                  label: context.l10n.learnCameraPractice,
                ),
              ],
            ),
    );
  }
}

/// Persistent safe-area bottom bar keeping navigation & primary CTA reachable.
class LessonBottomActionBar extends StatelessWidget {
  const LessonBottomActionBar({
    super.key,
    required this.position,
    required this.total,
    required this.primaryLabel,
    required this.onPrimary,
    this.primaryBusy = false,
    this.primaryIcon,
    this.onPrevious,
    this.statusHint,
  });

  final int position;
  final int total;
  final String primaryLabel;
  final VoidCallback? onPrimary;
  final bool primaryBusy;
  final IconData? primaryIcon;
  final VoidCallback? onPrevious;
  final String? statusHint;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final size = MediaQuery.sizeOf(context);
    final textScale = MediaQuery.textScalerOf(context).scale(1);
    final compactHeight =
        size.height - MediaQuery.viewInsetsOf(context).bottom < 460;
    final stackControls = size.width < 420 && textScale >= 1.45;
    final iconOnlyPrev = size.width < 400 && textScale >= 1.4;
    final progress = total > 0 ? (position / total).clamp(0.0, 1.0) : 0.0;
    final positionText = '$position/$total';

    final positionPill = Semantics(
      label: context.l10n.learnLessonP0OfP1(position, total),
      child: ExcludeSemantics(
        child: Container(
          key: const ValueKey('lesson-position-badge'),
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
          decoration: BoxDecoration(
            color: scheme.primary.withValues(alpha: 0.12),
            borderRadius: BorderRadius.circular(20),
          ),
          child: Text(
            positionText,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w800,
              color: scheme.primary,
            ),
          ),
        ),
      ),
    );

    final prevButton = Tooltip(
      message: context.l10n.learnPreviousLesson,
      child: Semantics(
        button: true,
        label: context.l10n.learnPreviousLesson,
        child: OutlinedButton(
          key: const ValueKey('lesson-prev-button'),
          onPressed: onPrevious,
          style: OutlinedButton.styleFrom(
            minimumSize: const Size(48, 48),
            padding: EdgeInsets.symmetric(
              horizontal: iconOnlyPrev ? 10 : 8,
              vertical: 10,
            ),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(14),
            ),
            side: BorderSide(
              color: onPrevious == null
                  ? scheme.outlineVariant.withValues(alpha: 0.5)
                  : scheme.outlineVariant,
            ),
            tapTargetSize: MaterialTapTargetSize.padded,
          ),
          child: iconOnlyPrev
              ? Icon(
                  Icons.chevron_left,
                  size: 22,
                  semanticLabel: context.l10n.learnPreviousLesson,
                )
              : Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.chevron_left, size: 18),
                    SizedBox(width: 2),
                    Text(
                      context.l10n.learnPreviousLesson,
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ],
                ),
        ),
      ),
    );

    final primaryButton = AppButton(
      primaryLabel,
      key: const ValueKey('lesson-primary-action'),
      icon: primaryIcon,
      busy: primaryBusy,
      fill: true,
      onPressed: onPrimary,
    );

    return ConstrainedBox(
      constraints: BoxConstraints(maxHeight: size.height),
      child: SingleChildScrollView(
        child: Material(
          key: const ValueKey('lesson-bottom-bar'),
          color: scheme.surface,
          surfaceTintColor: Colors.transparent,
          child: DecoratedBox(
            decoration: BoxDecoration(
              border: Border(top: BorderSide(color: scheme.outlineVariant)),
            ),
            child: SafeArea(
              top: false,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  // Thin progress bar giving immediate spatial orientation in the topic.
                  Semantics(
                    label: context.l10n.learnLessonProgressP0OfP1(
                      position,
                      total,
                    ),
                    child: ExcludeSemantics(
                      child: SizedBox(
                        height: 3,
                        width: double.infinity,
                        child: ColoredBox(
                          color: scheme.outlineVariant.withValues(alpha: 0.35),
                          child: Align(
                            alignment: Alignment.centerLeft,
                            child: FractionallySizedBox(
                              widthFactor: progress,
                              child: ColoredBox(color: scheme.primary),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                  Padding(
                    padding: EdgeInsets.fromLTRB(
                      12,
                      compactHeight ? 6 : 8,
                      12,
                      compactHeight ? 6 : 10,
                    ),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        if (stackControls)
                          Row(
                            children: [
                              prevButton,
                              const SizedBox(width: 8),
                              positionPill,
                              const SizedBox(width: 8),
                              Expanded(child: primaryButton),
                            ],
                          )
                        else
                          Row(
                            children: [
                              positionPill,
                              const SizedBox(width: 8),
                              prevButton,
                              const SizedBox(width: 8),
                              Expanded(child: primaryButton),
                            ],
                          ),
                        if (statusHint != null &&
                            statusHint!.isNotEmpty &&
                            !compactHeight) ...[
                          const SizedBox(height: 4),
                          Text(
                            statusHint!,
                            style: TextStyle(
                              fontSize: 12,
                              color: scheme.onSurfaceVariant,
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Single collapsed trigger button for step-by-step movement thumbnails.
class LessonStepFramesTrigger extends StatelessWidget {
  const LessonStepFramesTrigger({
    super.key,
    required this.wordName,
    required this.images,
    this.enabled = true,
  });

  final String wordName;
  final List<String> images;
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    if (images.length <= 1) return const SizedBox.shrink();
    final scheme = Theme.of(context).colorScheme;
    return Semantics(
      button: true,
      label: context.l10n.learnViewEachStepP0FramesInSequence(images.length),
      child: OutlinedButton(
        key: const ValueKey('lesson-step-frames-trigger'),
        onPressed: enabled
            ? () => showLessonStepFramesSheet(
                context,
                wordName: wordName,
                images: images,
              )
            : null,
        style: OutlinedButton.styleFrom(
          minimumSize: const Size(double.infinity, 48),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
          side: BorderSide(color: scheme.outlineVariant),
          tapTargetSize: MaterialTapTargetSize.padded,
        ),
        child: Row(
          children: [
            Icon(Icons.view_carousel_outlined, size: 20, color: scheme.primary),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                context.l10n.learnViewEachStep,
                style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
              ),
            ),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
              decoration: BoxDecoration(
                color: scheme.primary.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Text(
                context.l10n.learnP0Images(images.length),
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  color: scheme.primary,
                ),
              ),
            ),
            const SizedBox(width: 4),
            Icon(Icons.chevron_right, size: 18, color: scheme.onSurfaceVariant),
          ],
        ),
      ),
    );
  }
}

/// Opens the bottom sheet (or dialog on desktop) showing step thumbnails.
Future<void> showLessonStepFramesSheet(
  BuildContext context, {
  required String wordName,
  required List<String> images,
}) {
  return showAdaptivePanel<void>(
    context: context,
    maxWidth: 640,
    builder: (sheetContext) =>
        LessonStepFramesSheet(wordName: wordName, images: images),
  );
}

class LessonStepFramesSheet extends StatefulWidget {
  const LessonStepFramesSheet({
    super.key,
    required this.wordName,
    required this.images,
  });

  final String wordName;
  final List<String> images;

  @override
  State<LessonStepFramesSheet> createState() => _LessonStepFramesSheetState();
}

class _LessonStepFramesSheetState extends State<LessonStepFramesSheet> {
  int _active = 0;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final total = widget.images.length;
    final current = _active.clamp(0, total - 1);
    final size = MediaQuery.sizeOf(context);
    final textScale = MediaQuery.textScalerOf(context).scale(1);
    final previewHeight = (size.height * 0.32).clamp(150.0, 270.0);
    final stripHeight = (74.0 + 18.0 * textScale.clamp(1.0, 2.0));
    final wrapNav = size.width < 430 || textScale >= 1.25;

    final prevStepBtn = OutlinedButton.icon(
      key: const ValueKey('step-frame-prev'),
      onPressed: current > 0
          ? () => setState(() => _active = current - 1)
          : null,
      style: OutlinedButton.styleFrom(
        minimumSize: const Size(48, 48),
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
      icon: const Icon(Icons.chevron_left, size: 18),
      label: Text(context.l10n.learnPreviousStep),
    );

    final nextStepBtn = OutlinedButton.icon(
      key: const ValueKey('step-frame-next'),
      onPressed: current + 1 < total
          ? () => setState(() => _active = current + 1)
          : null,
      style: OutlinedButton.styleFrom(
        minimumSize: const Size(48, 48),
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
      icon: const Icon(Icons.chevron_right, size: 18),
      label: Text(context.l10n.learnNextStep),
    );

    final stepCounter = Text(
      context.l10n.learnStepP0P1(current + 1, total),
      textAlign: TextAlign.center,
      style: TextStyle(
        fontSize: 13,
        fontWeight: FontWeight.w700,
        color: scheme.onSurface,
      ),
    );

    return SafeArea(
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: size.height * 0.85),
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Center(
                child: Container(
                  width: 36,
                  height: 4,
                  margin: const EdgeInsets.only(bottom: 12),
                  decoration: BoxDecoration(
                    color: scheme.outlineVariant,
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
              Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Semantics(
                          header: true,
                          child: Heading(
                            context.l10n.learnFramesInSequence,
                            size: 18,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          context.l10n.learnP0StepP1P2(
                            widget.wordName,
                            current + 1,
                            total,
                          ),
                          style: TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                            color: scheme.onSurfaceVariant,
                          ),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    tooltip: context.l10n.learnClose,
                    onPressed: () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              SignPhoto(
                widget.images[current],
                word: context.l10n.learnP0StepP1(widget.wordName, current + 1),
                height: previewHeight,
              ),
              const SizedBox(height: 12),
              if (wrapNav)
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  alignment: WrapAlignment.spaceBetween,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [prevStepBtn, stepCounter, nextStepBtn],
                )
              else
                Row(
                  children: [
                    prevStepBtn,
                    Expanded(child: stepCounter),
                    nextStepBtn,
                  ],
                ),
              const SizedBox(height: 14),
              SizedBox(
                height: stripHeight,
                child: SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: [
                      for (var i = 0; i < total; i++)
                        Padding(
                          padding: const EdgeInsets.only(right: 10),
                          child: Semantics(
                            button: true,
                            selected: current == i,
                            label: context.l10n.learnViewStepP0OfP1(
                              i + 1,
                              total,
                            ),
                            child: InkWell(
                              key: ValueKey('step-frame-thumb-$i'),
                              borderRadius: BorderRadius.circular(14),
                              onTap: () => setState(() => _active = i),
                              child: Container(
                                width: 76,
                                padding: const EdgeInsets.all(3),
                                decoration: BoxDecoration(
                                  borderRadius: BorderRadius.circular(14),
                                  border: Border.all(
                                    color: current == i
                                        ? scheme.primary
                                        : scheme.outlineVariant,
                                    width: current == i ? 2 : 1,
                                  ),
                                ),
                                child: Column(
                                  children: [
                                    Expanded(
                                      child: SignPhoto(
                                        widget.images[i],
                                        width: 68,
                                        height: 58,
                                        word: context.l10n.learnP0StepP1(
                                          widget.wordName,
                                          i + 1,
                                        ),
                                      ),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      context.l10n.learnStepP0(i + 1),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: TextStyle(
                                        fontSize: 11,
                                        fontWeight: current == i
                                            ? FontWeight.w800
                                            : FontWeight.w600,
                                        color: current == i
                                            ? scheme.primary
                                            : scheme.onSurfaceVariant,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Compact card for meaning, usage example, and collapsed learning tips.
class LessonDetailsCard extends StatefulWidget {
  const LessonDetailsCard({
    super.key,
    required this.word,
    this.hasStepFrames = false,
  });

  final LearningRecord word;
  final bool hasStepFrames;

  @override
  State<LessonDetailsCard> createState() => _LessonDetailsCardState();
}

class _LessonDetailsCardState extends State<LessonDetailsCard> {
  bool _tipsExpanded = false;

  @override
  void didUpdateWidget(covariant LessonDetailsCard oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.word['_id'] != widget.word['_id']) {
      _tipsExpanded = false;
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final definition = '${widget.word['definition'] ?? ''}'.trim();
    final showDefinition =
        context.l10n.localeName == 'en' || hasLearningDefinition(definition);
    final example = '${widget.word['usageExample'] ?? ''}'.trim();
    final notes = '${widget.word['notes'] ?? ''}'.trim();
    final source = '${widget.word['source'] ?? ''}'.trim();
    final contentSource = widget.word['contentSource'] as String?;

    return AppCard(
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final section in [
            ('learningGoal', context.l10n.learnGoalVietnamese),
            ('socialUse', context.l10n.learnSocialUseVietnamese),
            ('instructionText', context.l10n.learnInstructionsVietnamese),
          ])
            if ('${widget.word[section.$1] ?? ''}'.trim().isNotEmpty) ...[
              Semantics(header: true, child: Heading(section.$2, size: 15)),
              const SizedBox(height: 4),
              BodyText(
                '${widget.word[section.$1]}'.trim(),
                color: scheme.onSurface,
              ),
              const SizedBox(height: 12),
            ],
          if (showDefinition) ...[
            Heading(context.l10n.learnMeaning, size: 15),
            const SizedBox(height: 4),
            LearningMeaning(widget.word),
          ],
          if (example.isNotEmpty) ...[
            if (showDefinition) const SizedBox(height: 12),
            Heading(context.l10n.learnUsageExampleVietnamese, size: 15),
            const SizedBox(height: 4),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              decoration: BoxDecoration(
                color: scheme.primary.withValues(alpha: 0.06),
                borderRadius: BorderRadius.circular(10),
                border: Border(
                  left: BorderSide(color: scheme.primary, width: 3),
                ),
              ),
              child: BodyText('“$example”', color: scheme.onSurface),
            ),
          ],
          if (showDefinition || example.isNotEmpty) AiDraftBadge(contentSource),
          if (showDefinition || example.isNotEmpty) ...[
            const SizedBox(height: 10),
            Divider(height: 1, color: scheme.outlineVariant),
          ],
          Semantics(
            button: true,
            expanded: _tipsExpanded,
            label: _tipsExpanded
                ? context.l10n.learnCollapseLearningTips
                : context.l10n.learnExpandLearningTips,
            child: InkWell(
              key: const ValueKey('lesson-tips-toggle'),
              borderRadius: BorderRadius.circular(10),
              onTap: () => setState(() => _tipsExpanded = !_tipsExpanded),
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 48),
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 8),
                  child: Row(
                    children: [
                      Icon(
                        Icons.lightbulb_outline_rounded,
                        size: 19,
                        color: lessonToneColor(context, 'review'),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          notes.isNotEmpty
                              ? context.l10n.learnLearningTipsNotesVietnamese
                              : context.l10n.learnLearningTips,
                          style: TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w700,
                            color: scheme.onSurface,
                          ),
                        ),
                      ),
                      Icon(
                        _tipsExpanded
                            ? Icons.keyboard_arrow_up_rounded
                            : Icons.keyboard_arrow_down_rounded,
                        color: scheme.onSurfaceVariant,
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
          if (_tipsExpanded)
            Padding(
              key: const ValueKey('lesson-tips-content'),
              padding: const EdgeInsets.only(top: 4, bottom: 4),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  BodyText(context.l10n.learnUse05PlaybackToObserveHand),
                  const SizedBox(height: 4),
                  BodyText(
                    widget.hasStepFrames
                        ? context.l10n.learnOpenViewEachStepToCompareEach
                        : context.l10n.learnFollowTheSampleOnceOrTwiceThen,
                  ),
                  if (notes.isNotEmpty) ...[
                    const SizedBox(height: 10),
                    Text(
                      context.l10n.learnSourceNotesVietnamese,
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w700,
                        color: scheme.onSurface,
                      ),
                    ),
                    const SizedBox(height: 4),
                    BodyText(notes),
                  ],
                ],
              ),
            ),
          if (source.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(
              context.l10n.learnSourceP0(source),
              style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
            ),
          ],
        ],
      ),
    );
  }
}

/// Compact list of lessons in the current page/group, preserving TextButton keys.
class LessonGroupListSection extends StatelessWidget {
  const LessonGroupListSection({
    super.key,
    required this.words,
    required this.page,
    required this.pageSize,
    required this.activeIndex,
    required this.finished,
    required this.busy,
    required this.isUnlocked,
    required this.isSeen,
    required this.isCameraDone,
    required this.onChoose,
  });

  final List<LearningRecord> words;
  final int page;
  final int pageSize;
  final int activeIndex;
  final bool finished;
  final bool busy;
  final bool Function(int index) isUnlocked;
  final bool Function(LearningRecord word) isSeen;
  final bool Function(LearningRecord word) isCameraDone;
  final ValueChanged<LearningRecord> onChoose;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return AppCard(
      padding: const EdgeInsets.fromLTRB(12, 12, 12, 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Heading(context.l10n.learnLessonsInThisGroup, size: 16),
              ),
              Text(
                context.l10n.learnP0Lessons(words.length),
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: scheme.onSurfaceVariant,
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          for (final (i, item) in words.indexed)
            _buildRow(context, i, item, scheme),
        ],
      ),
    );
  }

  Widget _buildRow(
    BuildContext context,
    int i,
    LearningRecord item,
    ColorScheme scheme,
  ) {
    final unlocked = isUnlocked(i);
    final selected = !finished && i == activeIndex;
    final stage = '${item['stage'] ?? 'LEARNING'}';
    final number = (page - 1) * pageSize + i + 1;
    final IconData icon;
    final Color iconColor;
    if (!unlocked) {
      icon = Icons.lock_outline_rounded;
      iconColor = lessonToneColor(context, 'muted');
    } else if (selected) {
      icon = Icons.play_circle_rounded;
      iconColor = scheme.primary;
    } else if (stage == 'REMEMBERED') {
      icon = Icons.check_circle_rounded;
      iconColor = lessonToneColor(context, 'remembered');
    } else if (stage == 'REVIEW') {
      icon = Icons.schedule_rounded;
      iconColor = lessonToneColor(context, 'review');
    } else if (isCameraDone(item) && item['cameraExempt'] != true) {
      icon = Icons.check_circle_rounded;
      iconColor = lessonToneColor(context, 'pass');
    } else if (isSeen(item)) {
      icon = Icons.visibility_outlined;
      iconColor = lessonToneColor(context, 'seen');
    } else {
      icon = Icons.play_circle_outline_rounded;
      iconColor = scheme.primary;
    }

    return Padding(
      padding: const EdgeInsets.only(bottom: 4),
      child: Semantics(
        selected: selected,
        child: TextButton(
          key: ValueKey('lesson-${item['_id']}'),
          style: TextButton.styleFrom(
            minimumSize: const Size(double.infinity, 48),
            alignment: Alignment.centerLeft,
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
            backgroundColor: selected
                ? scheme.primary.withValues(alpha: 0.12)
                : Colors.transparent,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(12),
              side: BorderSide(
                color: selected
                    ? scheme.primary.withValues(alpha: 0.45)
                    : Colors.transparent,
              ),
            ),
          ),
          onPressed: busy || !unlocked ? null : () => onChoose(item),
          child: Row(
            children: [
              Icon(icon, size: 18, color: iconColor),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  context.l10n.learnP0P1P2(
                    number,
                    item['word'],
                    unlocked ? '' : context.l10n.learnLocked3,
                  ),
                  style: TextStyle(
                    fontWeight: selected ? FontWeight.w800 : FontWeight.w600,
                    color: unlocked
                        ? scheme.onSurface
                        : scheme.onSurfaceVariant,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
