import 'package:flutter/material.dart';

import '../../l10n/l10n.dart';

/// Shared detailed 7-section sign recognition guide used in both FirstRun step 3
/// and the reopenable '?' help dialog on LiveCameraScreen.
class SignRecognitionGuideContent extends StatelessWidget {
  const SignRecognitionGuideContent({super.key});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final dark = theme.brightness == Brightness.dark;
    final l10n = context.l10n;
    final textScale = MediaQuery.textScalerOf(context).scale(1);
    final cardBg = dark
        ? scheme.surfaceContainerHigh
        : scheme.surfaceContainerLow;

    final sections = <({
      String id,
      IconData icon,
      String title,
      String body,
    })>[
      (
        id: 'prepare',
        icon: Icons.accessibility_new_rounded,
        title: l10n.signGuidePrepareTitle,
        body: l10n.signGuidePrepareBody,
      ),
      (
        id: 'camera',
        icon: Icons.videocam_outlined,
        title: l10n.signGuideCameraTitle,
        body: l10n.signGuideCameraBody,
      ),
      (
        id: 'round',
        icon: Icons.timer_outlined,
        title: l10n.signGuideRoundTitle,
        body: l10n.signGuideRoundBody,
      ),
      (
        id: 'select',
        icon: Icons.pan_tool_outlined,
        title: l10n.signGuideSelectTitle,
        body: l10n.signGuideSelectBody,
      ),
      (
        id: 'sentence',
        icon: Icons.chat_bubble_outline_rounded,
        title: l10n.signGuideSentenceTitle,
        body: l10n.signGuideSentenceBody,
      ),
      (
        id: 'troubleshoot',
        icon: Icons.lightbulb_outline_rounded,
        title: l10n.signGuideTroubleshootTitle,
        body: l10n.signGuideTroubleshootBody,
      ),
    ];

    return Column(
      key: const ValueKey('sign-recognition-guide-content'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (var i = 0; i < sections.length; i++) ...[
          Container(
            key: ValueKey('sign-guide-section-${sections[i].id}'),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: cardBg,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                color: scheme.outlineVariant.withValues(alpha: 0.7),
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: [
                    ExcludeSemantics(
                      child: Container(
                        width: 24,
                        height: 24,
                        decoration: BoxDecoration(
                          color: scheme.primary,
                          borderRadius: BorderRadius.circular(8),
                        ),
                        alignment: Alignment.center,
                        child: Text(
                          '${i + 1}',
                          style: theme.textTheme.labelSmall?.copyWith(
                            color: scheme.onPrimary,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    ExcludeSemantics(
                      child: Container(
                        width: 28,
                        height: 28,
                        decoration: BoxDecoration(
                          color: scheme.primaryContainer,
                          borderRadius: BorderRadius.circular(8),
                        ),
                        alignment: Alignment.center,
                        child: Icon(
                          sections[i].icon,
                          size: 16,
                          color: scheme.onPrimaryContainer,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Semantics(
                        header: true,
                        child: Text(
                          sections[i].title,
                          style: theme.textTheme.titleSmall?.copyWith(
                            fontWeight: FontWeight.w700,
                            color: scheme.onSurface,
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Text(
                  sections[i].body,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: scheme.onSurfaceVariant,
                    height: 1.45,
                  ),
                ),
                if (sections[i].id == 'round') ...[
                  const SizedBox(height: 8),
                  ExcludeSemantics(
                    child: _RoundFlowStrip(
                      recordLabel: l10n.signGuideRecordBarLabel,
                      compact: textScale >= 1.5,
                    ),
                  ),
                ],
                if (sections[i].id == 'select') ...[
                  const SizedBox(height: 8),
                  ExcludeSemantics(
                    child: _FingerChoiceStrip(
                      labels: [
                        l10n.signGuideFinger1,
                        l10n.signGuideFinger2,
                        l10n.signGuideFinger3,
                      ],
                      forceStack: textScale >= 1.5,
                    ),
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(height: 8),
        ],
        Container(
          key: const ValueKey('sign-guide-privacy-note'),
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          decoration: BoxDecoration(
            color: Color.alphaBlend(
              scheme.primaryContainer.withValues(alpha: dark ? 0.35 : 0.55),
              scheme.surface,
            ),
            borderRadius: BorderRadius.circular(12),
            border: Border.all(
              color: scheme.primary.withValues(alpha: dark ? 0.45 : 0.3),
            ),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              ExcludeSemantics(
                child: Padding(
                  padding: const EdgeInsets.only(top: 1),
                  child: Icon(
                    Icons.verified_user_outlined,
                    size: 18,
                    color: scheme.primary,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  l10n.signGuidePrivacyLine,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: scheme.onSurface,
                    height: 1.45,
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

class _RoundFlowStrip extends StatelessWidget {
  const _RoundFlowStrip({required this.recordLabel, required this.compact});

  final String recordLabel;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;

    final dial = Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
      decoration: BoxDecoration(
        color: scheme.primaryContainer,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: scheme.primary, width: 1.5),
      ),
      child: Text(
        '3 · 2 · 1',
        style: theme.textTheme.labelSmall?.copyWith(
          color: scheme.onPrimaryContainer,
          fontWeight: FontWeight.w800,
        ),
      ),
    );

    final bar = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        Row(
          children: [
            Container(
              width: 7,
              height: 7,
              decoration: BoxDecoration(
                color: scheme.error,
                shape: BoxShape.circle,
              ),
            ),
            const SizedBox(width: 6),
            Expanded(
              child: Text(
                recordLabel,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.labelSmall?.copyWith(
                  color: scheme.onSurface,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
            const SizedBox(width: 6),
            Text(
              '~4s',
              style: theme.textTheme.labelSmall?.copyWith(
                color: scheme.onSurface,
                fontWeight: FontWeight.w700,
              ),
            ),
          ],
        ),
        const SizedBox(height: 4),
        ClipRRect(
          borderRadius: BorderRadius.circular(999),
          child: Container(
            height: 6,
            color: scheme.onSurface.withValues(alpha: 0.14),
            alignment: Alignment.centerLeft,
            child: FractionallySizedBox(
              widthFactor: 0.72,
              child: Container(color: scheme.primary),
            ),
          ),
        ),
      ],
    );

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      decoration: BoxDecoration(
        color: scheme.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: scheme.primary.withValues(alpha: 0.25)),
      ),
      child: compact
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    dial,
                    const SizedBox(width: 6),
                    Icon(
                      Icons.arrow_forward_rounded,
                      size: 16,
                      color: scheme.onSurfaceVariant,
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                bar,
              ],
            )
          : Row(
              children: [
                dial,
                const SizedBox(width: 8),
                Icon(
                  Icons.arrow_forward_rounded,
                  size: 16,
                  color: scheme.onSurfaceVariant,
                ),
                const SizedBox(width: 8),
                Expanded(child: bar),
              ],
            ),
    );
  }
}

class _FingerChoiceStrip extends StatelessWidget {
  const _FingerChoiceStrip({required this.labels, required this.forceStack});

  final List<String> labels;
  final bool forceStack;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;

    Widget buildCard(int rank, String label) {
      final active = rank == 1;
      final fg = active ? scheme.onPrimaryContainer : scheme.onSurface;
      final subFg = active
          ? scheme.onPrimaryContainer
          : scheme.onSurfaceVariant;
      return Container(
        key: ValueKey('sign-guide-finger-$rank'),
        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 8),
        decoration: BoxDecoration(
          color: active ? scheme.primaryContainer : scheme.surface,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: active ? scheme.primary : scheme.outlineVariant,
            width: 1.5,
          ),
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          mainAxisSize: MainAxisSize.max,
          children: [
            Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    SizedBox(
                      width: 22,
                      height: 22,
                      child: CustomPaint(
                        painter: _FingerCountPainter(count: rank, color: fg),
                      ),
                    ),
                    const SizedBox(width: 4),
                    Text(
                      '$rank',
                      style: theme.textTheme.labelLarge?.copyWith(
                        fontWeight: FontWeight.w800,
                        color: fg,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Text(
                  label,
                  textAlign: TextAlign.center,
                  style: theme.textTheme.labelSmall?.copyWith(
                    fontWeight: FontWeight.w600,
                    color: subFg,
                    height: 1.25,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            ClipRRect(
              borderRadius: BorderRadius.circular(999),
              child: Container(
                height: 4,
                color: scheme.onSurface.withValues(alpha: 0.14),
                alignment: Alignment.centerLeft,
                child: FractionallySizedBox(
                  widthFactor: active ? 0.78 : 0.0,
                  child: Container(color: scheme.primary),
                ),
              ),
            ),
          ],
        ),
      );
    }

    return LayoutBuilder(
      builder: (context, constraints) {
        final stack = forceStack || constraints.maxWidth < 250;
        if (stack) {
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (var i = 0; i < 3; i++) ...[
                buildCard(i + 1, labels[i]),
                if (i < 2) const SizedBox(height: 6),
              ],
            ],
          );
        }
        return IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (var i = 0; i < 3; i++) ...[
                Expanded(child: buildCard(i + 1, labels[i])),
                if (i < 2) const SizedBox(width: 6),
              ],
            ],
          ),
        );
      },
    );
  }
}

class _FingerCountPainter extends CustomPainter {
  const _FingerCountPainter({required this.count, required this.color});

  final int count;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final scale = size.width / 24;
    canvas.save();
    canvas.scale(scale, scale);
    final stroke = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.9
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    // Palm base shared across 1, 2, 3 fingers.
    final palm = RRect.fromRectAndRadius(
      const Rect.fromLTWH(6.5, 12.2, 11.2, 9.2),
      const Radius.circular(4.5),
    );
    canvas.drawRRect(palm, stroke);

    // Thumb tucked on left side.
    canvas.drawLine(const Offset(6.5, 16.5), const Offset(4.4, 14.3), stroke);

    // Extended fingers (1 = index, 2 = index + middle, 3 = index + middle + ring).
    final xs = switch (count) {
      1 => const [9.4],
      2 => const [9.0, 12.4],
      _ => const [8.4, 11.8, 15.2],
    };
    final tops = switch (count) {
      1 => const [3.8],
      2 => const [4.2, 3.4],
      _ => const [4.8, 3.4, 4.6],
    };
    for (var i = 0; i < xs.length; i++) {
      canvas.drawLine(Offset(xs[i], tops[i]), Offset(xs[i], 12.2), stroke);
    }

    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant _FingerCountPainter old) =>
      old.count != count || old.color != color;
}

/// Vector hero illustration for the sign recognition step and '?' help dialog.
class SignGuideHeroArt extends StatelessWidget {
  const SignGuideHeroArt({super.key, this.size = 52});

  final double size;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return ExcludeSemantics(
      child: SizedBox(
        width: size,
        height: size,
        child: CustomPaint(
          painter: _SignGuideHeroPainter(
            primary: scheme.primary,
            accent: scheme.secondary,
          ),
        ),
      ),
    );
  }
}

class _SignGuideHeroPainter extends CustomPainter {
  const _SignGuideHeroPainter({required this.primary, required this.accent});

  final Color primary;
  final Color accent;

  @override
  void paint(Canvas canvas, Size size) {
    final s = size.width / 96;
    canvas.save();
    canvas.scale(s, s);

    // Soft backdrop circle.
    canvas.drawCircle(
      const Offset(48, 48),
      38,
      Paint()..color = primary.withValues(alpha: 0.14),
    );

    // Signing hand silhouette.
    final palm = RRect.fromRectAndRadius(
      const Rect.fromLTWH(24, 44, 28, 28),
      const Radius.circular(11),
    );
    canvas.drawRRect(palm, Paint()..color = primary.withValues(alpha: 0.22));
    final handStroke = Paint()
      ..color = primary
      ..style = PaintingStyle.stroke
      ..strokeWidth = 3.4
      ..strokeCap = StrokeCap.round;
    canvas.drawRRect(palm, handStroke);
    for (final finger in const [
      (29.0, 29.0, 44.0),
      (36.0, 24.0, 44.0),
      (43.0, 27.0, 44.0),
      (49.0, 33.0, 46.0),
    ]) {
      canvas.drawLine(
        Offset(finger.$1, finger.$2),
        Offset(finger.$1, finger.$3),
        handStroke,
      );
    }
    canvas.drawLine(const Offset(18, 50), const Offset(25, 59), handStroke);

    // Voice wave arcs on right side to represent sign -> speech.
    final waveStroke = Paint()
      ..color = accent
      ..style = PaintingStyle.stroke
      ..strokeWidth = 3.4
      ..strokeCap = StrokeCap.round;
    canvas.drawArc(
      const Rect.fromLTWH(56, 36, 16, 24),
      -0.75,
      1.5,
      false,
      waveStroke,
    );
    canvas.drawArc(
      const Rect.fromLTWH(64, 28, 20, 40),
      -0.8,
      1.6,
      false,
      waveStroke..color = accent.withValues(alpha: 0.7),
    );

    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant _SignGuideHeroPainter old) =>
      old.primary != primary || old.accent != accent;
}

/// Opens the standalone sign recognition guide dialog from LiveCameraScreen's '?' button.
Future<void> showSignRecognitionGuideDialog(BuildContext context) {
  return showDialog<void>(
    context: context,
    animationStyle: MediaQuery.disableAnimationsOf(context)
        ? AnimationStyle.noAnimation
        : null,
    builder: (_) => const SignRecognitionGuideDialog(),
  );
}

/// Reopenable dialog showing the exact same sign recognition guide content as FirstRun step 3.
class SignRecognitionGuideDialog extends StatelessWidget {
  const SignRecognitionGuideDialog({super.key});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final dark = theme.brightness == Brightness.dark;
    final media = MediaQuery.of(context);
    final l10n = context.l10n;
    final textScale = media.textScaler.scale(1);
    final compactArt = media.size.width < 380 && textScale >= 1.75;
    final headerBg = dark
        ? scheme.surfaceContainerHigh
        : scheme.surfaceContainerLow;
    const buttonStyle = ButtonStyle(
      minimumSize: WidgetStatePropertyAll(Size(48, 48)),
    );

    return Dialog(
      key: const ValueKey('sign-guide-dialog'),
      insetPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 16),
      backgroundColor: scheme.surface,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20),
        side: BorderSide(color: scheme.outlineVariant.withValues(alpha: 0.7)),
      ),
      clipBehavior: Clip.antiAlias,
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxWidth: 520,
          maxHeight: media.size.height * 0.9,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Container(
              padding: const EdgeInsets.fromLTRB(16, 8, 8, 8),
              decoration: BoxDecoration(
                color: headerBg,
                border: Border(
                  bottom: BorderSide(
                    color: scheme.outlineVariant.withValues(alpha: 0.6),
                  ),
                ),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      l10n.signGuideDialogHeader,
                      style: theme.textTheme.labelMedium?.copyWith(
                        color: scheme.onSurfaceVariant,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                  TextButton.icon(
                    key: const ValueKey('sign-guide-close-top'),
                    style: buttonStyle.copyWith(
                      padding: const WidgetStatePropertyAll(
                        EdgeInsets.symmetric(horizontal: 10),
                      ),
                      tapTargetSize: MaterialTapTargetSize.padded,
                    ),
                    onPressed: () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close, size: 18),
                    label: Text(l10n.signGuideClose),
                  ),
                ],
              ),
            ),
            Flexible(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(16, 14, 16, 16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 10,
                      ),
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(
                          color: scheme.outlineVariant.withValues(alpha: 0.65),
                        ),
                        gradient: LinearGradient(
                          begin: Alignment.topLeft,
                          end: Alignment.bottomRight,
                          colors: [
                            Color.alphaBlend(
                              scheme.primaryContainer.withValues(
                                alpha: dark ? 0.5 : 0.75,
                              ),
                              scheme.surface,
                            ),
                            scheme.surface,
                          ],
                        ),
                      ),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.center,
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Semantics(
                                  header: true,
                                  child: Text(
                                    l10n.signGuideStepTitle,
                                    style: theme.textTheme.titleMedium?.copyWith(
                                      fontWeight: FontWeight.w800,
                                      height: 1.25,
                                    ),
                                  ),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  l10n.signGuideStepSubtitle,
                                  style: theme.textTheme.bodySmall?.copyWith(
                                    color: scheme.onSurfaceVariant,
                                    height: 1.4,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          if (!compactArt) ...[
                            const SizedBox(width: 10),
                            const SignGuideHeroArt(),
                          ],
                        ],
                      ),
                    ),
                    const SizedBox(height: 14),
                    const SignRecognitionGuideContent(),
                  ],
                ),
              ),
            ),
            Container(
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 12),
              decoration: BoxDecoration(
                color: headerBg,
                border: Border(
                  top: BorderSide(
                    color: scheme.outlineVariant.withValues(alpha: 0.6),
                  ),
                ),
              ),
              child: Align(
                alignment: Alignment.centerRight,
                child: FilledButton(
                  key: const ValueKey('sign-guide-done'),
                  style: buttonStyle,
                  onPressed: () => Navigator.of(context).pop(),
                  child: Text(l10n.signGuideClose),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
