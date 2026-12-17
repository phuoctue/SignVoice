import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../core/app_theme_models.dart';
import '../core/theme.dart';

/// Subtle, non-interactive animated motif layer rendered behind page content.
/// Automatically disables animation when OS reduce-motion or high-contrast is on.
class ThemeMotifBackdrop extends StatefulWidget {
  const ThemeMotifBackdrop({
    super.key,
    required this.enabled,
    required this.child,
  });

  final bool enabled;
  final Widget child;

  @override
  State<ThemeMotifBackdrop> createState() => _ThemeMotifBackdropState();
}

class _ThemeMotifBackdropState extends State<ThemeMotifBackdrop>
    with SingleTickerProviderStateMixin {
  AnimationController? _controller;

  bool _shouldAnimate(BuildContext context, AppThemeItem theme) {
    if (!widget.enabled) return false;
    if (theme.motif == 'none' || theme.motif.isEmpty) return false;
    final media = MediaQuery.maybeOf(context);
    if (media != null && (media.disableAnimations || media.highContrast)) {
      return false;
    }
    return true;
  }

  void _syncAnimation(bool animate) {
    if (animate) {
      _controller ??= AnimationController(
        vsync: this,
        duration: const Duration(seconds: 18),
      );
      if (!_controller!.isAnimating) {
        _controller!.repeat();
      }
    } else {
      _controller?.stop();
    }
  }

  @override
  void dispose() {
    _controller?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final ext = Theme.of(context).extension<SignVoiceThemeExtension>();
    final theme = ext?.activeTheme ?? builtInDefaultTheme;
    final animate = _shouldAnimate(context, theme);
    _syncAnimation(animate);

    if (!animate || _controller == null) {
      return widget.child;
    }

    final scheme = Theme.of(context).colorScheme;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Stack(
      fit: StackFit.passthrough,
      children: [
        Positioned.fill(
          child: IgnorePointer(
            child: ExcludeSemantics(
              child: RepaintBoundary(
                child: AnimatedBuilder(
                  animation: _controller!,
                  builder: (_, _) => CustomPaint(
                    painter: _MotifPainter(
                      motif: theme.motif,
                      progress: _controller!.value,
                      primary: scheme.primary,
                      accent: scheme.secondary,
                      isDark: isDark,
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
        widget.child,
      ],
    );
  }
}

class _MotifPainter extends CustomPainter {
  const _MotifPainter({
    required this.motif,
    required this.progress,
    required this.primary,
    required this.accent,
    required this.isDark,
  });

  final String motif;
  final double progress;
  final Color primary;
  final Color accent;
  final bool isDark;

  @override
  void paint(Canvas canvas, Size size) {
    if (size.isEmpty) return;
    final alpha = isDark ? 24 : 26;
    final primaryPaint = Paint()..color = primary.withAlpha(alpha);
    final accentPaint = Paint()..color = accent.withAlpha(alpha);
    final angle = progress * math.pi * 2;

    if (motif == 'ruong-bac-thang' || motif == 'bien-xanh') {
      final stroke = Paint()
        ..color = primary.withAlpha(alpha)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2;
      for (var i = 0; i < 3; i++) {
        final yBase = size.height * (0.22 + i * 0.28);
        final path = Path();
        for (double x = 0; x <= size.width; x += 24) {
          final dy = math.sin((x / 90) + angle + i) * 10;
          if (x == 0) {
            path.moveTo(x, yBase + dy);
          } else {
            path.lineTo(x, yBase + dy);
          }
        }
        canvas.drawPath(path, stroke);
      }
      return;
    }

    // Floating petals, lanterns, leaves, blossoms, snowflakes, or sunbeams.
    const count = 7;
    for (var i = 0; i < count; i++) {
      final seed = (i + 1) * 1.37;
      final xFrac = ((i + 0.5) / count) + math.sin(angle + seed) * 0.035;
      final yFrac = ((progress + i / count) % 1.0);
      final cx = xFrac * size.width;
      final cy = yFrac * size.height;
      final paint = i.isEven ? primaryPaint : accentPaint;
      final radius = 6.0 + (i % 3) * 4.0;
      if (motif == 'den-long') {
        canvas.drawOval(
          Rect.fromCenter(
            center: Offset(cx, cy),
            width: radius * 1.5,
            height: radius * 2.0,
          ),
          paint,
        );
      } else if (motif == 'sen-hong' || motif == 'thu' || motif == 'xuan') {
        canvas.save();
        canvas.translate(cx, cy);
        canvas.rotate(angle + seed);
        canvas.drawOval(
          Rect.fromCenter(
            center: Offset.zero,
            width: radius * 2.1,
            height: radius * 1.1,
          ),
          paint,
        );
        canvas.restore();
      } else {
        canvas.drawCircle(Offset(cx, cy), radius * 0.85, paint);
      }
    }
  }

  @override
  bool shouldRepaint(covariant _MotifPainter oldDelegate) =>
      oldDelegate.progress != progress ||
      oldDelegate.motif != motif ||
      oldDelegate.primary != primary ||
      oldDelegate.accent != accent ||
      oldDelegate.isDark != isDark;
}
