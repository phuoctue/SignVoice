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
    // Pass the animation directly as CustomPainter's repaint listenable so
    // ticks repaint the isolated canvas without rebuilding widgets/painters.
    final motifLayer = CustomPaint(
      painter: _MotifPainter(
        motif: theme.motif,
        animation: animate ? _controller : null,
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
              child: ShaderMask(
                shaderCallback: (bounds) => RadialGradient(
                  center: const Alignment(0.0, -0.15),
                  radius: 0.95,
                  stops: const [0.0, 0.55, 1.0],
                  colors: [
                    Colors.black.withAlpha(24),
                    Colors.black.withAlpha(68),
                    Colors.black.withAlpha(204),
                  ],
                ).createShader(bounds),
                blendMode: BlendMode.dstIn,
                child: RepaintBoundary(child: motifLayer),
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
  _MotifPainter({
    required this.motif,
    required this.animation,
    required this.primary,
    required this.accent,
    required this.isDark,
  }) : super(repaint: animation);

  final String motif;
  final Animation<double>? animation;
  final Color primary;
  final Color accent;
  final bool isDark;

  @override
  void paint(Canvas canvas, Size size) {
    if (size.isEmpty) return;
    final progress = animation?.value ?? 0.18;
    final fillAlpha = isDark ? 16 : 14;
    final strokeAlpha = isDark ? 32 : 28;
    final primaryFill = Paint()..color = primary.withAlpha(fillAlpha);
    final accentFill = Paint()..color = accent.withAlpha(fillAlpha);
    final primaryStroke = Paint()
      ..color = primary.withAlpha(strokeAlpha)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.25;
    final accentStroke = Paint()
      ..color = accent.withAlpha(strokeAlpha)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.2;
    final angle = progress * math.pi * 2;

    if (motif == 'ruong-bac-thang' ||
        motif == 'bien-xanh' ||
        motif == 'vinh-da') {
      for (var i = 0; i < 3; i++) {
        final yBase = size.height * (0.20 + i * 0.30);
        final path = Path();
        for (double x = 0; x <= size.width; x += 24) {
          final dy = math.sin((x / 96) + angle + i * 1.1) * 9;
          if (x == 0) {
            path.moveTo(x, yBase + dy);
          } else {
            path.lineTo(x, yBase + dy);
          }
        }
        canvas.drawPath(path, i.isEven ? primaryStroke : accentStroke);
      }
      if (motif == 'vinh-da') {
        for (var i = 0; i < 2; i++) {
          final cx = size.width * (0.14 + i * 0.72);
          final cy = size.height * (0.26 + i * 0.46);
          final peak = Path()
            ..moveTo(cx - 16, cy + 13)
            ..quadraticBezierTo(cx, cy - 16, cx + 16, cy + 13)
            ..close();
          canvas.drawPath(peak, primaryFill);
          canvas.drawPath(peak, primaryStroke);
        }
      }
      return;
    }

    if (motif == 'rung-tre') {
      const stalks = [0.08, 0.90];
      for (var i = 0; i < stalks.length; i++) {
        final x = size.width * stalks[i] + math.sin(angle + i) * 3;
        final stroke = i.isEven ? primaryStroke : accentStroke;
        canvas.drawLine(Offset(x, 0), Offset(x, size.height), stroke);
        for (double y = 72; y < size.height; y += 136) {
          canvas.drawLine(Offset(x - 4, y), Offset(x + 4, y), stroke);
          final dir = i.isEven ? 1.0 : -1.0;
          final leaf = Path()
            ..moveTo(x, y - 4)
            ..quadraticBezierTo(x + 12 * dir, y - 12, x + 19 * dir, y - 4)
            ..quadraticBezierTo(x + 10 * dir, y + 2, x, y - 4);
          canvas.drawPath(leaf, i.isEven ? primaryFill : accentFill);
          canvas.drawPath(leaf, stroke);
        }
      }
      return;
    }

    const count = 6;
    for (var i = 0; i < count; i++) {
      final seed = (i + 1) * 1.37;
      final xFrac = ((i + 0.5) / count) + math.sin(angle + seed) * 0.03;
      final yFrac = ((progress + i / count) % 1.0);
      final cx = xFrac * size.width;
      final cy = yFrac * size.height;
      final fill = i.isEven ? primaryFill : accentFill;
      final stroke = i.isEven ? primaryStroke : accentStroke;
      final r = 5.5 + (i % 3) * 2.2;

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
      oldDelegate.animation != animation ||
      oldDelegate.motif != motif ||
      oldDelegate.primary != primary ||
      oldDelegate.accent != accent ||
      oldDelegate.isDark != isDark;
}

LinearGradient themeHeroBackdropGradient(String artworkKey) {
  switch (artworkKey) {
    case 'sen-hong':
      return const LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        stops: [0.0, 0.48, 0.78, 1.0],
        colors: [
          Color(0xFFFCE7F3),
          Color(0xFFFBCFE8),
          Color(0xFF0D9488),
          Color(0xFF064E3B),
        ],
      );
    case 'den-long':
      return const LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        stops: [0.0, 0.52, 1.0],
        colors: [Color(0xFF2E1025), Color(0xFF7C2D12), Color(0xFFB45309)],
      );
    case 'ruong-bac-thang':
      return const LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        stops: [0.0, 0.46, 0.84, 1.0],
        colors: [
          Color(0xFFFEF08A),
          Color(0xFFFDE68A),
          Color(0xFF15803D),
          Color(0xFF14532D),
        ],
      );
    case 'bien-xanh':
      return const LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        stops: [0.0, 0.52, 0.82, 1.0],
        colors: [
          Color(0xFF38BDF8),
          Color(0xFFBAE6FD),
          Color(0xFF06B6D4),
          Color(0xFF0369A1),
        ],
      );
    case 'xuan':
      return const LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        stops: [0.0, 0.55, 0.86, 1.0],
        colors: [
          Color(0xFFFFE4E6),
          Color(0xFFFECDD3),
          Color(0xFF4ADE80),
          Color(0xFF16A34A),
        ],
      );
    case 'ha':
      return const LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        stops: [0.0, 0.50, 0.84, 1.0],
        colors: [
          Color(0xFF0284C7),
          Color(0xFF38BDF8),
          Color(0xFF0369A1),
          Color(0xFF0C4A6E),
        ],
      );
    case 'thu':
      return const LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        stops: [0.0, 0.52, 0.86, 1.0],
        colors: [
          Color(0xFFFDE68A),
          Color(0xFFFDBA74),
          Color(0xFFD97706),
          Color(0xFF92400E),
        ],
      );
    case 'dong':
      return const LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        stops: [0.0, 0.52, 0.86, 1.0],
        colors: [
          Color(0xFF1E3A8A),
          Color(0xFF60A5FA),
          Color(0xFF475569),
          Color(0xFF334155),
        ],
      );
    case 'trang-ram':
      return const LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        stops: [0.0, 0.56, 0.82, 1.0],
        colors: [
          Color(0xFF1E1B4B),
          Color(0xFF3730A3),
          Color(0xFF1E1B4B),
          Color(0xFF0F0D2E),
        ],
      );
    case 'ca-phe':
      return const LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        stops: [0.0, 0.55, 1.0],
        colors: [Color(0xFF431407), Color(0xFF7C2D12), Color(0xFF9A3412)],
      );
    case 'rung-tre':
      return const LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        stops: [0.0, 0.52, 1.0],
        colors: [Color(0xFFDCFCE7), Color(0xFF86EFAC), Color(0xFF14532D)],
      );
    case 'bang-lang':
      return const LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        stops: [0.0, 0.56, 1.0],
        colors: [Color(0xFFEDE9FE), Color(0xFFDDD6FE), Color(0xFFC4B5FD)],
      );
    case 'dieu-giay':
      return const LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        stops: [0.0, 0.56, 0.88, 1.0],
        colors: [
          Color(0xFF0284C7),
          Color(0xFF7DD3FC),
          Color(0xFF86EFAC),
          Color(0xFF16A34A),
        ],
      );
    case 'vinh-da':
      return const LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        stops: [0.0, 0.52, 0.84, 1.0],
        colors: [
          Color(0xFFA7F3D0),
          Color(0xFFD1FAE5),
          Color(0xFF10B981),
          Color(0xFF047857),
        ],
      );
    case 'dem-sao':
      return const LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        stops: [0.0, 0.55, 1.0],
        colors: [Color(0xFF050A1F), Color(0xFF172554), Color(0xFF1E40AF)],
      );
    case 'hoa-mai':
      return const LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        stops: [0.0, 0.52, 1.0],
        colors: [Color(0xFF7F1D1D), Color(0xFFB91C1C), Color(0xFFD97706)],
      );
    default:
      return const LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        stops: [0.0, 0.52, 1.0],
        colors: [Color(0xFF0F172A), Color(0xFF1E3A8A), Color(0xFF0F766E)],
      );
  }
}

/// Illustrated hero banner card for Trang chủ and Cá nhân.
/// Renders the active theme artwork at the top fitted cleanly over a matching
/// backdrop gradient with a soft fade into an opaque surface scrim so focal art
/// is never cropped at narrow or wide widths and text stays WCAG AA compliant.
/// Automatically hides the decorative artwork in OS high-contrast mode.
class ThemeHeroBanner extends StatelessWidget {
  const ThemeHeroBanner({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.fromLTRB(16, 12, 16, 16),
    this.bannerHeight = 120,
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
                    DecoratedBox(
                      decoration: BoxDecoration(
                        gradient: themeHeroBackdropGradient(
                          activeTheme.artworkKey,
                        ),
                      ),
                    ),
                    Center(
                      child: ShaderMask(
                        shaderCallback: (bounds) => const LinearGradient(
                          begin: Alignment.centerLeft,
                          end: Alignment.centerRight,
                          stops: [0.0, 0.07, 0.93, 1.0],
                          colors: [
                            Colors.transparent,
                            Colors.black,
                            Colors.black,
                            Colors.transparent,
                          ],
                        ).createShader(bounds),
                        blendMode: BlendMode.dstIn,
                        child: SvgPicture.asset(
                          asset,
                          fit: BoxFit.contain,
                          alignment: Alignment.center,
                          excludeFromSemantics: true,
                        ),
                      ),
                    ),
                    DecoratedBox(
                      decoration: BoxDecoration(
                        gradient: LinearGradient(
                          begin: Alignment.topCenter,
                          end: Alignment.bottomCenter,
                          stops: const [0.54, 0.82, 1.0],
                          colors: [
                            scheme.surface.withAlpha(0),
                            scheme.surface.withAlpha(135),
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
