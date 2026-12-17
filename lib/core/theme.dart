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

Color _safeErrorColor(Color surface, bool dark) {
  final preferred = dark ? const Color(0xFFFCA5A5) : const Color(0xFFB91C1C);
  if (contrastRatio(preferred, surface) >= 4.5) return preferred;
  return dark ? const Color(0xFFFEE2E2) : const Color(0xFF991B1B);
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

  final ColorScheme scheme;
  final Color scaffoldBackground;
  if (isBuiltinDefault) {
    scheme =
        ColorScheme.fromSeed(
          seedColor: AppColors.blue,
          brightness: dark ? Brightness.dark : Brightness.light,
        ).copyWith(
          primary: dark ? const Color(0xFF93C5FD) : const Color(0xFF1E40AF),
          onPrimary: dark ? AppColors.ink : Colors.white,
          surface: dark ? const Color(0xFF1E293B) : Colors.white,
          onSurface: dark ? const Color(0xFFF8FAFC) : AppColors.ink,
          onSurfaceVariant: dark
              ? const Color(0xFFE2E8F0)
              : const Color(0xFF334155),
        );
    scaffoldBackground = dark ? const Color(0xFF0F172A) : AppColors.canvas;
  } else {
    final safeTokens = tokens.meetsWcagAA
        ? tokens
        : (dark
              ? builtInDefaultTheme.palette.dark
              : builtInDefaultTheme.palette.light);
    final base = ColorScheme.fromSeed(
      seedColor: safeTokens.primary,
      brightness: dark ? Brightness.dark : Brightness.light,
    );
    final primaryContainer = safeTokens.surfaceAlt;
    final onPrimaryContainer =
        contrastRatio(safeTokens.primary, primaryContainer) >= 4.5
        ? safeTokens.primary
        : safeTokens.text;
    scheme = base.copyWith(
      primary: safeTokens.primary,
      onPrimary: safeTokens.primaryContrast,
      primaryContainer: primaryContainer,
      onPrimaryContainer: onPrimaryContainer,
      secondary: safeTokens.accent,
      onSecondary:
          contrastRatio(Colors.white, safeTokens.accent) >=
              contrastRatio(const Color(0xFF0F172A), safeTokens.accent)
          ? Colors.white
          : const Color(0xFF0F172A),
      surface: safeTokens.surface,
      surfaceContainerHighest: safeTokens.surfaceAlt,
      onSurface: safeTokens.text,
      onSurfaceVariant: safeTokens.mutedText,
      outlineVariant: safeTokens.border,
      error: _safeErrorColor(safeTokens.surface, dark),
    );
    scaffoldBackground = safeTokens.background;
  }

  final theme = ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor: scaffoldBackground,
    extensions: [
      SignVoiceThemeExtension(activeTheme: resolved, tokens: tokens),
    ],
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
