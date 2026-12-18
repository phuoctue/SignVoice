import 'package:flutter/material.dart';

import '../../../core/app_theme_models.dart';
import '../../../l10n/l10n.dart';

/// Semantic tones derived from the active theme with WCAG AA (AAA in high-contrast) contrast.
class CameraVisualPalette {
  const CameraVisualPalette._({
    required this.passFg,
    required this.passBg,
    required this.passBorder,
    required this.retryFg,
    required this.retryBg,
    required this.retryBorder,
    required this.infoFg,
    required this.infoBg,
    required this.infoBorder,
    required this.viewfinderBg,
    required this.viewfinderBorder,
    required this.bracketColor,
    required this.handColor,
    required this.poseColor,
  });

  static Color _pickReadable(
    List<Color> candidates,
    Color background,
    double minRatio,
    Color fallback,
  ) {
    for (final candidate in candidates) {
      if (contrastRatio(candidate, background) >= minRatio) return candidate;
    }
    return fallback;
  }

  factory CameraVisualPalette.of(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final dark = theme.brightness == Brightness.dark;
    final highContrast = MediaQuery.highContrastOf(context);
    final minContrast = highContrast ? 7.0 : 4.5;
    final passCandidates = dark
        ? const [
            Color(0xFF4ADE80),
            Color(0xFF86EFAC),
            Color(0xFFBBF7D0),
            Color(0xFFDCFCE7),
          ]
        : const [Color(0xFF166534), Color(0xFF14532D), Color(0xFF052E16)];
    final retryCandidates = dark
        ? const [
            Color(0xFFFBBF24),
            Color(0xFFFCD34D),
            Color(0xFFFDE68A),
            Color(0xFFFEF3C7),
          ]
        : const [Color(0xFF92400E), Color(0xFF78350F), Color(0xFF451A03)];
    final passBg = Color.alphaBlend(
      passCandidates.first.withValues(alpha: dark ? 0.14 : 0.09),
      scheme.surface,
    );
    final retryBg = Color.alphaBlend(
      retryCandidates.first.withValues(alpha: dark ? 0.14 : 0.10),
      scheme.surface,
    );
    final passFg = _pickReadable(
      passCandidates,
      passBg,
      minContrast,
      scheme.onSurface,
    );
    final retryFg = _pickReadable(
      retryCandidates,
      retryBg,
      minContrast,
      scheme.onSurface,
    );
    return CameraVisualPalette._(
      passFg: passFg,
      passBg: passBg,
      passBorder: highContrast
          ? passFg
          : passFg.withValues(alpha: dark ? 0.55 : 0.45),
      retryFg: retryFg,
      retryBg: retryBg,
      retryBorder: highContrast
          ? retryFg
          : retryFg.withValues(alpha: dark ? 0.55 : 0.45),
      infoFg: scheme.primary,
      infoBg: scheme.surfaceContainerLow,
      infoBorder: highContrast ? scheme.outline : scheme.outlineVariant,
      viewfinderBg: dark
          ? Color.alphaBlend(
              Colors.black.withValues(alpha: 0.35),
              scheme.surface,
            )
          : const Color(0xFF141414),
      viewfinderBorder: highContrast ? scheme.outline : scheme.outlineVariant,
      bracketColor: scheme.primary,
      handColor: scheme.primary,
      poseColor: Colors.white70,
    );
  }

  final Color passFg, passBg, passBorder;
  final Color retryFg, retryBg, retryBorder;
  final Color infoFg, infoBg, infoBorder;
  final Color viewfinderBg, viewfinderBorder, bracketColor;
  final Color handColor, poseColor;
}

/// Visual score bar anchored to the policy pass threshold (e.g. 50%).
class CameraScoreThresholdMeter extends StatelessWidget {
  const CameraScoreThresholdMeter({
    super.key,
    required this.threshold,
    this.score,
    this.bestScore,
    this.passed = false,
    this.isRetry = false,
    this.liveHint,
    this.compact = false,
  });

  final double threshold;
  final double? score;
  final double? bestScore;
  final bool passed;
  final bool isRetry;
  final String? liveHint;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final palette = CameraVisualPalette.of(context);
    final dark = Theme.of(context).brightness == Brightness.dark;

    final clampedThreshold = threshold.clamp(0.0, 1.0);
    final thresholdPct = (clampedThreshold * 100).round();
    final scorePct = score == null
        ? null
        : (score!.clamp(0.0, 1.0) * 100).round();
    final bestPct = bestScore == null
        ? null
        : (bestScore!.clamp(0.0, 1.0) * 100).round();
    final fillRatio = score == null ? 0.0 : score!.clamp(0.0, 1.0);

    final Color fillColor;
    if (passed) {
      fillColor = palette.passFg;
    } else if (isRetry) {
      fillColor = palette.retryFg;
    } else {
      fillColor = scheme.primary;
    }

    final String centerCaption;
    if (liveHint != null && liveHint!.isNotEmpty) {
      centerCaption = liveHint!;
    } else if (isRetry && score != null && score! < clampedThreshold) {
      final needed = (thresholdPct - scorePct!).clamp(1, 100);
      centerCaption = context.l10n.learnP0MoreToReachP1(needed, thresholdPct);
    } else if (isRetry && score != null && score! >= clampedThreshold) {
      centerCaption = context.l10n.learnScoreReachedP0ImproveFrameQuality(
        thresholdPct,
      );
    } else {
      centerCaption = context.l10n.learnPassThresholdP0(thresholdPct);
    }

    final rightCaption = bestPct != null
        ? context.l10n.learnBestP0(bestPct)
        : '100%';
    final semanticsLabel = scorePct != null
        ? context.l10n.learnSampleSimilarityP0OutOf100Pass(
            scorePct,
            thresholdPct,
            centerCaption,
          )
        : context.l10n.learnComparisonScoreBarPassThresholdP0Percent(
            thresholdPct,
            centerCaption,
          );

    return Semantics(
      key: const ValueKey('camera-score-meter'),
      label: semanticsLabel,
      child: Container(
        padding: compact
            ? const EdgeInsets.symmetric(vertical: 2)
            : const EdgeInsets.all(12),
        decoration: compact
            ? null
            : BoxDecoration(
                color: scheme.surfaceContainerLow,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(
                  color: passed
                      ? palette.passBorder
                      : isRetry
                      ? palette.retryBorder
                      : scheme.outlineVariant,
                ),
              ),
        child: ExcludeSemantics(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Wrap(
                alignment: WrapAlignment.spaceBetween,
                crossAxisAlignment: WrapCrossAlignment.center,
                spacing: 8,
                runSpacing: 4,
                children: [
                  Text(
                    context.l10n.learnSampleSimilarity,
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      color: scheme.onSurface,
                    ),
                  ),
                  Wrap(
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: 6,
                    runSpacing: 4,
                    children: [
                      if (scorePct != null) ...[
                        Text(
                          '$scorePct/100',
                          style: TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w800,
                            color: fillColor,
                          ),
                        ),
                      ],
                      Text(
                        context.l10n.learnPassAtP0(thresholdPct),
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: scheme.onSurfaceVariant,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
              const SizedBox(height: 10),
              LayoutBuilder(
                builder: (context, constraints) {
                  final width = constraints.maxWidth;
                  final markerX = (width * clampedThreshold).clamp(
                    6.0,
                    width - 6.0,
                  );
                  final fillWidth = (width * fillRatio).clamp(0.0, width);
                  return SizedBox(
                    height: 18,
                    child: Stack(
                      alignment: Alignment.centerLeft,
                      children: [
                        // Base track with subtle pass-zone tint beyond threshold.
                        ClipRRect(
                          borderRadius: BorderRadius.circular(9),
                          child: SizedBox(
                            height: 10,
                            width: width,
                            child: ColoredBox(
                              color: scheme.outlineVariant.withValues(
                                alpha: dark ? 0.5 : 0.65,
                              ),
                              child: Align(
                                alignment: Alignment.centerRight,
                                child: FractionallySizedBox(
                                  widthFactor: 1 - clampedThreshold,
                                  heightFactor: 1,
                                  child: ColoredBox(
                                    color: palette.passFg.withValues(
                                      alpha: dark ? 0.30 : 0.24,
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ),
                        // Current score bar.
                        if (fillWidth > 0)
                          ClipRRect(
                            borderRadius: BorderRadius.circular(9),
                            child: SizedBox(
                              height: 10,
                              width: fillWidth,
                              child: ColoredBox(color: fillColor),
                            ),
                          ),
                        // Vertical threshold marker tick.
                        Positioned(
                          left: markerX - 1.5,
                          child: Container(
                            width: 3,
                            height: 18,
                            decoration: BoxDecoration(
                              color: scheme.onSurface,
                              borderRadius: BorderRadius.circular(2),
                            ),
                          ),
                        ),
                      ],
                    ),
                  );
                },
              ),
              if (!compact) ...[
                const SizedBox(height: 6),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '0%',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                        color: scheme.onSurfaceVariant,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        centerCaption,
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: isRetry
                              ? palette.retryFg
                              : passed
                              ? palette.passFg
                              : scheme.onSurface,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Text(
                      rightCaption,
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                        color: scheme.onSurfaceVariant,
                      ),
                    ),
                  ],
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

/// Large framed viewfinder box with 4 corner guides and top HUD pills.
class CameraStageFrame extends StatelessWidget {
  const CameraStageFrame({
    super.key,
    required this.height,
    this.targetLabel,
    this.phaseBadge,
    this.phaseBadgeColor,
    required this.child,
    this.bottomOverlay,
  });

  final double height;
  final String? targetLabel;
  final String? phaseBadge;
  final Color? phaseBadgeColor;
  final Widget child;
  final Widget? bottomOverlay;

  @override
  Widget build(BuildContext context) {
    final palette = CameraVisualPalette.of(context);
    final highContrast = MediaQuery.highContrastOf(context);
    final showTarget = targetLabel != null && targetLabel!.isNotEmpty;
    final showPhase = phaseBadge != null && phaseBadge!.isNotEmpty;
    return ClipRRect(
      key: const ValueKey('camera-stage-frame'),
      borderRadius: BorderRadius.circular(18),
      child: Container(
        decoration: BoxDecoration(
          color: palette.viewfinderBg,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(
            color: palette.viewfinderBorder,
            width: highContrast ? 2 : 1.5,
          ),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (showTarget || showPhase)
              Padding(
                padding: const EdgeInsets.fromLTRB(12, 10, 12, 0),
                child: Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: 8,
                  runSpacing: 6,
                  children: [
                    if (showTarget)
                      _ViewfinderChip(
                        label: targetLabel!,
                        dotColor: palette.bracketColor,
                      ),
                    if (showPhase)
                      _ViewfinderChip(
                        label: phaseBadge!,
                        dotColor: phaseBadgeColor ?? palette.infoFg,
                      ),
                  ],
                ),
              ),
            SizedBox(
              height: height,
              child: Stack(
                fit: StackFit.expand,
                children: [
                  Positioned.fill(
                    child: CustomPaint(
                      painter: _CornerBracketsPainter(
                        palette.bracketColor.withValues(alpha: 0.7),
                      ),
                    ),
                  ),
                  Positioned.fill(child: child),
                  if (bottomOverlay != null)
                    Positioned(
                      left: 12,
                      right: 12,
                      bottom: 10,
                      child: bottomOverlay!,
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ViewfinderChip extends StatelessWidget {
  const _ViewfinderChip({required this.label, required this.dotColor});

  final String label;
  final Color dotColor;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: Colors.black.withValues(alpha: 0.72),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: Colors.white.withValues(alpha: 0.22)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 7,
            height: 7,
            decoration: BoxDecoration(color: dotColor, shape: BoxShape.circle),
          ),
          const SizedBox(width: 6),
          Flexible(
            child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w700,
                color: Color(0xFFF8FAFC),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _CornerBracketsPainter extends CustomPainter {
  const _CornerBracketsPainter(this.color);

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    const inset = 14.0;
    const arm = 22.0;
    const radius = 8.0;
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.2
      ..strokeCap = StrokeCap.round;

    final left = inset;
    final top = inset;
    final right = size.width - inset;
    final bottom = size.height - inset;
    if (right <= left + arm * 2 || bottom <= top + arm * 2) return;

    // Top-left
    canvas.drawPath(
      Path()
        ..moveTo(left, top + arm)
        ..lineTo(left, top + radius)
        ..quadraticBezierTo(left, top, left + radius, top)
        ..lineTo(left + arm, top),
      paint,
    );
    // Top-right
    canvas.drawPath(
      Path()
        ..moveTo(right - arm, top)
        ..lineTo(right - radius, top)
        ..quadraticBezierTo(right, top, right, top + radius)
        ..lineTo(right, top + arm),
      paint,
    );
    // Bottom-left
    canvas.drawPath(
      Path()
        ..moveTo(left, bottom - arm)
        ..lineTo(left, bottom - radius)
        ..quadraticBezierTo(left, bottom, left + radius, bottom)
        ..lineTo(left + arm, bottom),
      paint,
    );
    // Bottom-right
    canvas.drawPath(
      Path()
        ..moveTo(right - arm, bottom)
        ..lineTo(right - radius, bottom)
        ..quadraticBezierTo(right, bottom, right, bottom - radius)
        ..lineTo(right, bottom - arm),
      paint,
    );
  }

  @override
  bool shouldRepaint(_CornerBracketsPainter oldDelegate) =>
      oldDelegate.color != color;
}

/// Small theme-aware status pill for camera completion and mode badges.
class CameraBadgePill extends StatelessWidget {
  const CameraBadgePill({
    super.key,
    required this.text,
    required this.color,
    this.icon,
  });

  final String text;
  final Color color;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final highContrast = MediaQuery.highContrastOf(context);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: color.withValues(alpha: dark ? 0.16 : 0.11),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(
          color: highContrast
              ? color
              : color.withValues(alpha: dark ? 0.45 : 0.35),
          width: highContrast ? 1.5 : 1,
        ),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 14, color: color),
            const SizedBox(width: 5),
          ],
          Flexible(
            child: Text(
              text,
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
