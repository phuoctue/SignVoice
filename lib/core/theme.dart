import 'package:flutter/material.dart';

import 'app_theme_models.dart';

class AppColors {
  static const blue = Color(0xFF2563EB);
  static const teal = Color(0xFF14B8A6);
  static const green = Color(0xFF16A34A);
  static const red = Color(0xFFDC2626);
  static const purple = Color(0xFF7C3AED);
  static const ink = Color(0xFF0F172A);
  static const muted = Color(0xFF64748B);
  static const canvas = Color(0xFFF8FAFC);
}

class SignVoiceThemeExtension extends ThemeExtension<SignVoiceThemeExtension> {
  const SignVoiceThemeExtension({
    required this.activeTheme,
    required this.tokens,
  });

  final AppThemeItem activeTheme;
  final ThemePaletteTokens tokens;

  bool get hasSafePrimaryGradient => isPrimaryGradientSafe(
    primary: tokens.primary,
    accent: tokens.accent,
    label: tokens.primaryContrast,
  );

  Color get gradientEnd =>
      hasSafePrimaryGradient ? tokens.accent : tokens.primary;

  LinearGradient get primaryGradient => LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [tokens.primary, gradientEnd],
  );

  @override
  SignVoiceThemeExtension copyWith({
    AppThemeItem? activeTheme,
    ThemePaletteTokens? tokens,
  }) => SignVoiceThemeExtension(
    activeTheme: activeTheme ?? this.activeTheme,
    tokens: tokens ?? this.tokens,
  );

  @override
  SignVoiceThemeExtension lerp(
    covariant ThemeExtension<SignVoiceThemeExtension>? other,
    double t,
  ) {
    if (other is! SignVoiceThemeExtension) return this;
    return t < 0.5 ? this : other;
  }
}

Color _highContrastOn(Color background) {
  if (contrastRatio(Colors.white, background) >= 4.5) return Colors.white;
  if (contrastRatio(AppColors.ink, background) >= 4.5) return AppColors.ink;
  return contrastRatio(Colors.white, background) >=
          contrastRatio(Colors.black, background)
      ? Colors.white
      : Colors.black;
}

Color _safeErrorColor(List<Color> surfaces, bool dark) {
  final candidates = dark
      ? const [Color(0xFFFCA5A5), Color(0xFFFEE2E2), Colors.white]
      : const [Color(0xFFB91C1C), Color(0xFF991B1B), Color(0xFF7F1D1D), Colors.black];
  for (final candidate in candidates) {
    if (surfaces.every((bg) => contrastRatio(candidate, bg) >= 4.5)) {
      return candidate;
    }
  }
  return candidates.last;
}

ThemeData makeTheme({
  required bool dark,
  bool highContrast = true,
  AppThemeItem? activeTheme,
}) {
  // shortcut: ignored compatibility param kept until the 20 test callers migrate together.
  final resolved = activeTheme ?? builtInDefaultTheme;
  final isBuiltinDefault =
      resolved.key == builtInDefaultTheme.key &&
      resolved.palette == builtInDefaultTheme.palette;
  final tokens = dark ? resolved.palette.dark : resolved.palette.light;
  final safeTokens = isBuiltinDefault || tokens.meetsWcagAA
      ? tokens
      : (dark
            ? builtInDefaultTheme.palette.dark
            : builtInDefaultTheme.palette.light);

  final ColorScheme scheme;
  final Color scaffoldBackground;
  Color? textActionForeground;
  if (isBuiltinDefault) {
    final defaultSurface = dark ? const Color(0xFF1E293B) : Colors.white;
    final defaultBg = dark ? const Color(0xFF0F172A) : AppColors.canvas;
    final defaultError = _safeErrorColor([
      defaultSurface,
      defaultBg,
      safeTokens.surfaceAlt,
    ], dark);
    scheme =
        ColorScheme.fromSeed(
          seedColor: AppColors.blue,
          brightness: dark ? Brightness.dark : Brightness.light,
        ).copyWith(
          primary: safeTokens.primary,
          onPrimary: safeTokens.primaryContrast,
          primaryContainer: safeTokens.surfaceAlt,
          onPrimaryContainer: accessibleColorOn(
            safeTokens.primary,
            safeTokens.surfaceAlt,
            fallback: safeTokens.text,
          ),
          secondary: safeTokens.accent,
          onSecondary: _highContrastOn(safeTokens.accent),
          surface: defaultSurface,
          surfaceContainerHighest: safeTokens.surfaceAlt,
          onSurface: safeTokens.text,
          onSurfaceVariant: safeTokens.mutedText,
          outlineVariant: safeTokens.border,
          error: defaultError,
          onError: _highContrastOn(defaultError),
        );
    scaffoldBackground = defaultBg;
  } else {
    final base = ColorScheme.fromSeed(
      seedColor: safeTokens.primary,
      brightness: dark ? Brightness.dark : Brightness.light,
    );
    final primaryContainer = safeTokens.surfaceAlt;
    final onPrimaryContainer = accessibleColorOn(
      safeTokens.primary,
      primaryContainer,
      fallback: safeTokens.text,
    );
    final errorColor = _safeErrorColor([
      safeTokens.surface,
      safeTokens.background,
      safeTokens.surfaceAlt,
    ], dark);
    textActionForeground =
        contrastRatio(safeTokens.primary, safeTokens.surface) >= 4.5 &&
            contrastRatio(safeTokens.primary, safeTokens.background) >= 4.5
        ? safeTokens.primary
        : safeTokens.text;
    scheme = base.copyWith(
      primary: safeTokens.primary,
      onPrimary: safeTokens.primaryContrast,
      primaryContainer: primaryContainer,
      onPrimaryContainer: onPrimaryContainer,
      secondary: safeTokens.accent,
      onSecondary: _highContrastOn(safeTokens.accent),
      surface: safeTokens.surface,
      surfaceContainerHighest: safeTokens.surfaceAlt,
      onSurface: safeTokens.text,
      onSurfaceVariant: safeTokens.mutedText,
      outlineVariant: safeTokens.border,
      error: errorColor,
      onError: _highContrastOn(errorColor),
    );
    scaffoldBackground = safeTokens.background;
  }

  final theme = ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor: scaffoldBackground,
    extensions: [
      SignVoiceThemeExtension(activeTheme: resolved, tokens: safeTokens),
    ],
    filledButtonTheme: FilledButtonThemeData(
      style: ButtonStyle(
        backgroundBuilder: (context, states, child) {
          if (states.contains(WidgetState.disabled) ||
              MediaQuery.highContrastOf(context)) {
            return child ?? const SizedBox.shrink();
          }
          final ext = Theme.of(context).extension<SignVoiceThemeExtension>();
          if (ext == null || !ext.hasSafePrimaryGradient) {
            return child ?? const SizedBox.shrink();
          }
          return Builder(
            builder: (innerContext) {
              // Apply the theme gradient only to primary-filled buttons, never
              // to FilledButton.tonal or custom-colored (e.g. destructive) ones.
              if (Material.maybeOf(innerContext)?.color !=
                  Theme.of(innerContext).colorScheme.primary) {
                return child ?? const SizedBox.shrink();
              }
              return Ink(
                decoration: BoxDecoration(gradient: ext.primaryGradient),
                child: child,
              );
            },
          );
        },
      ),
    ),
    textButtonTheme: textActionForeground == null
        ? null
        : TextButtonThemeData(
            style: TextButton.styleFrom(foregroundColor: textActionForeground),
          ),
    outlinedButtonTheme: textActionForeground == null
        ? null
        : OutlinedButtonThemeData(
            style: OutlinedButton.styleFrom(
              foregroundColor: textActionForeground,
              side: BorderSide(color: scheme.outlineVariant),
            ),
          ),
    appBarTheme: AppBarTheme(
      backgroundColor: scheme.surface,
      foregroundColor: scheme.onSurface,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      centerTitle: false,
      titleTextStyle: TextStyle(
        color: scheme.onSurface,
        fontSize: 18,
        fontWeight: FontWeight.w700,
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: scheme.surface,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 17),
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(14)),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide(color: scheme.outlineVariant),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide(color: scheme.primary, width: 2),
      ),
    ),
    dividerTheme: DividerThemeData(color: scheme.outlineVariant, thickness: 1),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: scheme.surface,
      indicatorColor: scheme.primaryContainer,
      height: 72,
      labelTextStyle: WidgetStateProperty.all(
        const TextStyle(fontSize: 11, fontWeight: FontWeight.w600),
      ),
    ),
  );
  return theme.copyWith(
    appBarTheme: theme.appBarTheme.copyWith(
      titleTextStyle: theme.textTheme.titleLarge!.merge(
        theme.appBarTheme.titleTextStyle,
      ),
    ),
  );
}
