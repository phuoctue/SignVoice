import '../../../l10n/l10n.dart';

import 'package:flutter/material.dart';

import '../../../core/theme.dart';

/// Semantic tones with WCAG AA contrast in both light and dark modes.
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

  factory CameraVisualPalette.of(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    return CameraVisualPalette._(
      passFg: dark ? const Color(0xFF4ADE80) : const Color(0xFF15803D),
      passBg: dark ? const Color(0xFF0A2A20) : const Color(0xFFECFDF5),
      passBorder: dark ? const Color(0xFF22694D) : const Color(0xFF86EFAC),
      retryFg: dark ? const Color(0xFFFBBF24) : const Color(0xFFB45309),
      retryBg: dark ? const Color(0xFF2A200C) : const Color(0xFFFFFBEB),
      retryBorder: dark ? const Color(0xFF785719) : const Color(0xFFFCD34D),
      infoFg: dark ? const Color(0xFF93C5FD) : AppColors.blue,
      infoBg: dark ? const Color(0xFF11203B) : const Color(0xFFEFF6FF),
      infoBorder: dark ? const Color(0xFF284372) : const Color(0xFFBFDBFE),
      viewfinderBg: const Color(0xFF0B1325),
      viewfinderBorder: dark
          ? const Color(0xFF334155)
          : const Color(0xFF1E293B),
      bracketColor: const Color(0xFF60A5FA),
      handColor: const Color(0xFF38BDF8),
      poseColor: const Color(0xFF94A3B8),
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
        padding: EdgeInsets.all(compact ? 4 : 12),
        decoration: BoxDecoration(
          color: dark
              ? const Color(0xFF0F172A).withValues(alpha: 0.72)
              : scheme.surface.withValues(alpha: 0.92),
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
                              color: dark
                                  ? const Color(0xFF334155)
                                  : const Color(0xFFCBD5E1),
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
                              color: dark ? Colors.white : AppColors.ink,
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
    final showTarget = targetLabel != null && targetLabel!.isNotEmpty;
    final showPhase = phaseBadge != null && phaseBadge!.isNotEmpty;
    return ClipRRect(
      key: const ValueKey('camera-stage-frame'),
      borderRadius: BorderRadius.circular(18),
      child: Container(
        decoration: BoxDecoration(
          color: palette.viewfinderBg,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: palette.viewfinderBorder, width: 1.5),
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
        color: const Color(0xFF0F172A).withValues(alpha: 0.85),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: Colors.white.withValues(alpha: 0.18)),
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

/// Compact metric tile for recording quality and best score.
class CameraMetricTile extends StatelessWidget {
  const CameraMetricTile({
    super.key,
    required this.title,
    required this.value,
    required this.subtitle,
    this.valueColor,
  });

  final String title;
  final String value;
  final String subtitle;
  final Color? valueColor;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: dark
            ? const Color(0xFF0F172A).withValues(alpha: 0.68)
            : scheme.surface.withValues(alpha: 0.9),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: scheme.outlineVariant),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: scheme.onSurfaceVariant,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            value,
            style: TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w800,
              color: valueColor ?? scheme.onSurface,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            subtitle,
            style: TextStyle(fontSize: 11, color: scheme.onSurfaceVariant),
          ),
        ],
      ),
    );
  }
}

/// Small theme-aware status pill for camera policy and completion badges.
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
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: color.withValues(alpha: dark ? 0.16 : 0.11),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: color.withValues(alpha: dark ? 0.42 : 0.3)),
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
