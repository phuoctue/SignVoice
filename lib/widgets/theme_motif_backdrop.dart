import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';

import '../core/app_theme_models.dart';
import '../core/theme.dart';

/// Decorative motif layer rendered visibly behind page content.
/// Stays visible statically when motion is off; animates only when [enabled]
/// is true and OS reduce-motion / high-contrast are off. Hidden in high-contrast.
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

  bool _hasVisibleMotif(BuildContext context, AppThemeItem theme) {
    if (theme.motif == 'none' || theme.motif.isEmpty) return false;
    final media = MediaQuery.maybeOf(context);
    if (media != null && media.highContrast) return false;
    return true;
  }

  bool _shouldAnimate(BuildContext context, AppThemeItem theme) {
    if (!widget.enabled || !_hasVisibleMotif(context, theme)) return false;
    final media = MediaQuery.maybeOf(context);
    if (media != null && media.disableAnimations) return false;
    return true;
  }

  void _syncAnimation(bool animate) {
    if (animate) {
      _controller ??= AnimationController(
        vsync: this,
        duration: const Duration(seconds: 20),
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
    final showMotif = _hasVisibleMotif(context, theme);
    final animate = _shouldAnimate(context, theme);
    _syncAnimation(animate);

    if (!showMotif) {
      return widget.child;
    }

    final scheme = Theme.of(context).colorScheme;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final motifLayer = animate && _controller != null
        ? AnimatedBuilder(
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
          )
        : CustomPaint(
            painter: _MotifPainter(
              motif: theme.motif,
              progress: 0.18,
              primary: scheme.primary,
              accent: scheme.secondary,
              isDark: isDark,
            ),
          );

    return Stack(
      fit: StackFit.passthrough,
      children: [
        Positioned.fill(
          child: IgnorePointer(
            child: ExcludeSemantics(
              child: RepaintBoundary(child: motifLayer),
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
    final fillAlpha = isDark ? 36 : 34;
    final strokeAlpha = isDark ? 68 : 62;
    final primaryFill = Paint()..color = primary.withAlpha(fillAlpha);
    final accentFill = Paint()..color = accent.withAlpha(fillAlpha);
    final primaryStroke = Paint()
      ..color = primary.withAlpha(strokeAlpha)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.8;
    final accentStroke = Paint()
      ..color = accent.withAlpha(strokeAlpha)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.7;
    final angle = progress * math.pi * 2;

    if (motif == 'ruong-bac-thang' ||
        motif == 'bien-xanh' ||
        motif == 'vinh-da') {
      for (var i = 0; i < 4; i++) {
        final yBase = size.height * (0.16 + i * 0.23);
        final path = Path();
        for (double x = 0; x <= size.width; x += 22) {
          final dy = math.sin((x / 84) + angle + i * 1.1) * 12;
          if (x == 0) {
            path.moveTo(x, yBase + dy);
          } else {
            path.lineTo(x, yBase + dy);
          }
        }
        canvas.drawPath(path, i.isEven ? primaryStroke : accentStroke);
      }
      if (motif == 'vinh-da') {
        for (var i = 0; i < 3; i++) {
          final cx = size.width * (0.2 + i * 0.32);
          final cy = size.height * (0.28 + (i % 2) * 0.42);
          final peak = Path()
            ..moveTo(cx - 22, cy + 18)
            ..quadraticBezierTo(cx, cy - 22, cx + 22, cy + 18)
            ..close();
          canvas.drawPath(peak, primaryFill);
          canvas.drawPath(peak, primaryStroke);
        }
      }
      return;
    }

    if (motif == 'rung-tre') {
      const stalks = [0.12, 0.34, 0.68, 0.88];
      for (var i = 0; i < stalks.length; i++) {
        final x = size.width * stalks[i] + math.sin(angle + i) * 4;
        final stroke = i.isEven ? primaryStroke : accentStroke;
        canvas.drawLine(Offset(x, 0), Offset(x, size.height), stroke);
        for (double y = 48; y < size.height; y += 92) {
          canvas.drawLine(Offset(x - 6, y), Offset(x + 6, y), stroke);
          final dir = i.isEven ? 1.0 : -1.0;
          final leaf = Path()
            ..moveTo(x, y - 6)
            ..quadraticBezierTo(x + 16 * dir, y - 16, x + 26 * dir, y - 6)
            ..quadraticBezierTo(x + 14 * dir, y + 2, x, y - 6);
          canvas.drawPath(leaf, i.isEven ? primaryFill : accentFill);
          canvas.drawPath(leaf, stroke);
        }
      }
      return;
    }

    const count = 9;
    for (var i = 0; i < count; i++) {
      final seed = (i + 1) * 1.37;
      final xFrac = ((i + 0.5) / count) + math.sin(angle + seed) * 0.04;
      final yFrac = ((progress + i / count) % 1.0);
      final cx = xFrac * size.width;
      final cy = yFrac * size.height;
      final fill = i.isEven ? primaryFill : accentFill;
      final stroke = i.isEven ? primaryStroke : accentStroke;
      final r = 8.0 + (i % 3) * 4.0;

      if (motif == 'den-long') {
        final rect = Rect.fromCenter(
          center: Offset(cx, cy),
          width: r * 1.7,
          height: r * 2.1,
        );
        canvas.drawOval(rect, fill);
        canvas.drawOval(rect, stroke);
        canvas.drawLine(
          Offset(cx, cy + r * 1.05),
          Offset(cx, cy + r * 1.55),
          accentStroke,
        );
      } else if (motif == 'dieu-giay') {
        canvas.save();
        canvas.translate(cx, cy);
        canvas.rotate(math.sin(angle + seed) * 0.25);
        final kite = Path()
          ..moveTo(0, -r * 1.3)
          ..lineTo(r, 0)
          ..lineTo(0, r * 1.5)
          ..lineTo(-r, 0)
          ..close();
        canvas.drawPath(kite, fill);
        canvas.drawPath(kite, stroke);
        canvas.restore();
      } else if (motif == 'trang-ram' || motif == 'dem-sao') {
        final star = Path();
        const pts = 4;
        for (var p = 0; p < pts * 2; p++) {
          final rad = p.isEven ? r * 1.25 : r * 0.45;
          final a = (p * math.pi / pts) + angle * 0.5;
          final px = cx + math.cos(a) * rad;
          final py = cy + math.sin(a) * rad;
          if (p == 0) {
            star.moveTo(px, py);
          } else {
            star.lineTo(px, py);
          }
        }
        star.close();
        canvas.drawPath(star, fill);
        canvas.drawPath(star, stroke);
      } else if (motif == 'dong') {
        for (var k = 0; k < 3; k++) {
          final a = angle * 0.4 + k * math.pi / 3;
          canvas.drawLine(
            Offset(cx - math.cos(a) * r, cy - math.sin(a) * r),
            Offset(cx + math.cos(a) * r, cy + math.sin(a) * r),
            stroke,
          );
        }
      } else if (motif == 'ca-phe') {
        canvas.save();
        canvas.translate(cx, cy);
        canvas.rotate(seed);
        final bean = Rect.fromCenter(
          center: Offset.zero,
          width: r * 1.8,
          height: r * 1.2,
        );
        canvas.drawOval(bean, fill);
        canvas.drawOval(bean, stroke);
        canvas.drawLine(Offset(-r * 0.6, 0), Offset(r * 0.6, 0), stroke);
        canvas.restore();
      } else if (motif == 'sen-hong' ||
          motif == 'thu' ||
          motif == 'xuan' ||
          motif == 'bang-lang' ||
          motif == 'hoa-mai') {
        canvas.save();
        canvas.translate(cx, cy);
        canvas.rotate(angle * 0.6 + seed);
        if (motif == 'hoa-mai' || motif == 'bang-lang' || motif == 'xuan') {
          for (var p = 0; p < 5; p++) {
            canvas.save();
            canvas.rotate(p * 2 * math.pi / 5);
            final petal = Rect.fromCenter(
              center: Offset(0, -r * 0.55),
              width: r * 0.72,
              height: r * 0.95,
            );
            canvas.drawOval(petal, fill);
            canvas.drawOval(petal, stroke);
            canvas.restore();
          }
        } else {
          final leaf = Rect.fromCenter(
            center: Offset.zero,
            width: r * 2.1,
            height: r * 1.1,
          );
          canvas.drawOval(leaf, fill);
          canvas.drawOval(leaf, stroke);
        }
        canvas.restore();
      } else {
        canvas.drawCircle(Offset(cx, cy), r, fill);
        canvas.drawCircle(Offset(cx, cy), r, stroke);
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

/// Illustrated hero banner card for Trang chủ and Cá nhân.
/// Renders the active theme artwork at the top with a soft gradient fade into
/// an opaque surface scrim so text always maintains WCAG AA contrast.
/// Automatically hides the decorative artwork in OS high-contrast mode.
class ThemeHeroBanner extends StatelessWidget {
  const ThemeHeroBanner({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.fromLTRB(16, 12, 16, 16),
    this.bannerHeight = 108,
  });

  final Widget child;
  final EdgeInsets padding;
  final double bannerHeight;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final highContrast = MediaQuery.highContrastOf(context);
    final ext = Theme.of(context).extension<SignVoiceThemeExtension>();
    final activeTheme = ext?.activeTheme ?? builtInDefaultTheme;
    final asset = themeArtworkAsset(activeTheme.artworkKey);

    return Container(
      decoration: BoxDecoration(
        color: scheme.surface,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(
          color: highContrast
              ? scheme.outlineVariant
              : Color.lerp(scheme.outlineVariant, scheme.primary, 0.32)!,
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (!highContrast && asset != null)
            ExcludeSemantics(
              child: SizedBox(
                key: const ValueKey('theme-hero-artwork'),
                height: bannerHeight,
                width: double.infinity,
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    ColoredBox(color: scheme.surfaceContainerHighest),
                    SvgPicture.asset(
                      asset,
                      fit: BoxFit.cover,
                      alignment: const Alignment(0, -0.15),
                      excludeFromSemantics: true,
                    ),
                    DecoratedBox(
                      decoration: BoxDecoration(
                        gradient: LinearGradient(
                          begin: Alignment.topCenter,
                          end: Alignment.bottomCenter,
                          stops: const [0.18, 0.68, 1.0],
                          colors: [
                            scheme.surface.withAlpha(0),
                            scheme.surface.withAlpha(155),
                            scheme.surface,
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ColoredBox(
            color: scheme.surface,
            child: Padding(padding: padding, child: child),
          ),
        ],
      ),
    );
  }
}
