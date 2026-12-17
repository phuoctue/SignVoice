import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';

import '../../core/app_state.dart';
import '../../core/app_theme_models.dart';
import '../../l10n/l10n.dart';
import '../../widgets/ui.dart';

Future<void> showThemePickerSheet(BuildContext context) {
  final scheme = Theme.of(context).colorScheme;
  return showAdaptivePanel<void>(
    context: context,
    maxWidth: 640,
    backgroundColor: scheme.surface,
    builder: (panelContext) => const ThemePickerSheet(),
  );
}

class ThemePaletteDots extends StatelessWidget {
  const ThemePaletteDots({
    super.key,
    required this.tokens,
    this.size = 10,
  });

  final ThemePaletteTokens tokens;
  final double size;

  @override
  Widget build(BuildContext context) {
    final borderColor = Theme.of(context).colorScheme.outlineVariant;
    final colors = [tokens.primary, tokens.accent, tokens.surfaceAlt];
    return ExcludeSemantics(
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          for (var i = 0; i < colors.length; i++) ...[
            if (i > 0) const SizedBox(width: 5),
            Container(
              width: size,
              height: size,
              decoration: BoxDecoration(
                color: colors[i],
                shape: BoxShape.circle,
                border: Border.all(color: borderColor, width: 0.9),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class ThemeArtworkPreview extends StatelessWidget {
  const ThemeArtworkPreview({
    super.key,
    required this.theme,
    this.width,
    this.height = 84,
    this.borderRadius = const BorderRadius.all(Radius.circular(12)),
  });

  final AppThemeItem theme;
  final double? width;
  final double height;
  final BorderRadius borderRadius;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final tokens = isDark ? theme.palette.dark : theme.palette.light;
    final asset = themeArtworkAsset(theme.artworkKey);
    return ClipRRect(
      borderRadius: borderRadius,
      child: Container(
        width: width,
        height: height,
        color: tokens.surfaceAlt,
        child: asset != null
            ? SvgPicture.asset(
                asset,
                fit: BoxFit.cover,
                excludeFromSemantics: true,
                placeholderBuilder: (_) => _FallbackArtwork(tokens: tokens),
              )
            : _FallbackArtwork(tokens: tokens),
      ),
    );
  }
}

class _FallbackArtwork extends StatelessWidget {
  const _FallbackArtwork({required this.tokens});

  final ThemePaletteTokens tokens;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      gradient: LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: [tokens.surfaceAlt, tokens.primary.withAlpha(70)],
      ),
    ),
    child: Center(
      child: Icon(
        Icons.palette_outlined,
        color: tokens.primary,
        size: 28,
      ),
    ),
  );
}

class ThemePickerSheet extends StatefulWidget {
  const ThemePickerSheet({super.key});

  @override
  State<ThemePickerSheet> createState() => _ThemePickerSheetState();
}

class _ThemePickerSheetState extends State<ThemePickerSheet> {
  bool _syncedLastWrite = true;
  int _writeSeq = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      unawaited(AppScope.of(context).refreshAppearance());
    });
  }

  Future<void> _updateAppearance(
    AppState state, {
    String? themeKey,
    ThemeMode? themeMode,
    bool? backgroundMotion,
  }) async {
    final seq = ++_writeSeq;
    final ok = await state.saveAppearance(
      themeKey: themeKey,
      themeMode: themeMode,
      backgroundMotion: backgroundMotion,
    );
    if (!mounted || seq != _writeSeq) return;
    setState(() => _syncedLastWrite = ok);
  }

  String _selectedLabel(
    BuildContext context,
    AppState state,
    AppThemeItem? seasonalTheme,
  ) {
    if (state.themeKey == 'seasonal') {
      return seasonalTheme != null
          ? context.l10n.themeSeasonalWithName(seasonalTheme.name)
          : context.l10n.themeSeasonalTitle;
    }
    if (state.themeKey == 'default') {
      return state.appearance.defaultTheme.name;
    }
    final resolved = state.resolvedTheme();
    return resolved.name;
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final scheme = Theme.of(context).colorScheme;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final reduceMotion = MediaQuery.disableAnimationsOf(context);
    final highContrast = MediaQuery.highContrastOf(context);
    final maxHeight = MediaQuery.sizeOf(context).height * 0.88;
    final textScale = MediaQuery.textScalerOf(context).scale(1);

    final appearance = state.appearance;
    final seasonalTheme = resolveSeasonalTheme(appearance);
    final defaultTheme = appearance.defaultTheme;
    final standardThemes = appearance.enabledStandardThemes;
    final showSeasonal =
        appearance.seasonalEnabled || state.themeKey == 'seasonal';
    final selectedName = _selectedLabel(context, state, seasonalTheme);
    final savedLocally =
        state.guest || state.accountId == null || !_syncedLastWrite;

    return ConstrainedBox(
      constraints: BoxConstraints(maxHeight: maxHeight),
      child: SafeArea(
        top: false,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const SizedBox(height: 10),
            Container(
              width: 40,
              height: 4,
              decoration: BoxDecoration(
                color: scheme.outlineVariant,
                borderRadius: BorderRadius.circular(2),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 12, 8),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          context.l10n.themePickerTitle,
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w800,
                            color: scheme.onSurface,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          context.l10n.themePickerSubtitle,
                          style: TextStyle(
                            fontSize: 13,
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
            ),
            Divider(height: 1, color: scheme.outlineVariant),
            Flexible(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(16, 14, 16, 16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (highContrast) ...[
                      Notice(context.l10n.themeHighContrastActive),
                      const SizedBox(height: 12),
                    ],
                    if (showSeasonal) ...[
                      _WideThemeOptionCard(
                        key: const ValueKey('theme-option-seasonal'),
                        title: seasonalTheme != null
                            ? context.l10n.themeSeasonalWithName(
                                seasonalTheme.name,
                              )
                            : context.l10n.themeSeasonalTitle,
                        subtitle: appearance.seasonalEnabled
                            ? context.l10n.themeSeasonalSubtitle
                            : context.l10n.themeSeasonalDisabled,
                        selected: state.themeKey == 'seasonal',
                        enabled: appearance.seasonalEnabled,
                        themePreview: seasonalTheme,
                        tokens: seasonalTheme == null
                            ? null
                            : (isDark
                                  ? seasonalTheme.palette.dark
                                  : seasonalTheme.palette.light),
                        leadingIcon: Icons.auto_awesome_outlined,
                        onTap: appearance.seasonalEnabled
                            ? () => _updateAppearance(
                                state,
                                themeKey: 'seasonal',
                              )
                            : null,
                      ),
                      const SizedBox(height: 10),
                    ],
                    _WideThemeOptionCard(
                      key: const ValueKey('theme-option-default'),
                      title: defaultTheme.name.isNotEmpty
                          ? defaultTheme.name
                          : context.l10n.themeDefaultTitle,
                      subtitle: defaultTheme.tagline.isNotEmpty
                          ? defaultTheme.tagline
                          : context.l10n.themeDefaultSubtitle,
                      selected: state.themeKey == 'default',
                      enabled: true,
                      themePreview: defaultTheme,
                      tokens: isDark
                          ? defaultTheme.palette.dark
                          : defaultTheme.palette.light,
                      onTap: () => _updateAppearance(
                        state,
                        themeKey: 'default',
                      ),
                    ),
                    if (standardThemes.isNotEmpty) ...[
                      const SizedBox(height: 12),
                      LayoutBuilder(
                        builder: (context, constraints) {
                          final singleCol =
                              constraints.maxWidth < 300 || textScale >= 1.6;
                          final columns = singleCol ? 1 : 2;
                          final cardWidth =
                              (constraints.maxWidth - (columns - 1) * 10) /
                              columns;
                          return Wrap(
                            spacing: 10,
                            runSpacing: 10,
                            children: [
                              for (var i = 0; i < standardThemes.length; i++)
                                SizedBox(
                                  width: cardWidth,
                                  child: _ThemeGridCard(
                                    key: ValueKey(
                                      'theme-option-${standardThemes[i].key}',
                                    ),
                                    indexLabel: (i + 1)
                                        .toString()
                                        .padLeft(2, '0'),
                                    theme: standardThemes[i],
                                    selected:
                                        state.themeKey == standardThemes[i].key,
                                    isDark: isDark,
                                    onTap: () => _updateAppearance(
                                      state,
                                      themeKey: standardThemes[i].key,
                                    ),
                                  ),
                                ),
                            ],
                          );
                        },
                      ),
                    ],
                    const SizedBox(height: 16),
                    _DisplayModeSection(
                      key: const ValueKey('theme-picker-mode'),
                      current: state.themeMode,
                      onChanged: (mode) =>
                          _updateAppearance(state, themeMode: mode),
                    ),
                    const SizedBox(height: 12),
                    _BackgroundMotionCard(
                      key: const ValueKey('theme-picker-motion'),
                      enabled: reduceMotion ? false : state.backgroundMotion,
                      reduceMotionActive: reduceMotion,
                      onChanged: reduceMotion
                          ? null
                          : (value) => _updateAppearance(
                              state,
                              backgroundMotion: value,
                            ),
                    ),
                  ],
                ),
              ),
            ),
            Divider(height: 1, color: scheme.outlineVariant),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 14),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          context.l10n.themeSelectedSummary(selectedName),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w700,
                            color: scheme.onSurface,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          savedLocally
                              ? context.l10n.themeSavedDeviceNote
                              : context.l10n.themeSavedAccountNote,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 12,
                            color: scheme.onSurfaceVariant,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 12),
                  FilledButton(
                    key: const ValueKey('theme-picker-done'),
                    style: FilledButton.styleFrom(
                      minimumSize: const Size(104, 48),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                      ),
                    ),
                    onPressed: () => Navigator.of(context).pop(),
                    child: Text(context.l10n.themeDone),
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

class _WideThemeOptionCard extends StatelessWidget {
  const _WideThemeOptionCard({
    super.key,
    required this.title,
    required this.subtitle,
    required this.selected,
    required this.enabled,
    this.themePreview,
    this.tokens,
    this.leadingIcon,
    this.onTap,
  });

  final String title;
  final String subtitle;
  final bool selected;
  final bool enabled;
  final AppThemeItem? themePreview;
  final ThemePaletteTokens? tokens;
  final IconData? leadingIcon;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final highContrast = MediaQuery.highContrastOf(context);
    final reduceMotion = MediaQuery.disableAnimationsOf(context);
    final primaryColor = tokens?.primary ?? scheme.primary;
    final accentColor = tokens?.accent ?? scheme.secondary;
    final surfaceColor = highContrast
        ? scheme.surface
        : (selected
              ? (tokens?.surfaceAlt ?? scheme.primaryContainer.withAlpha(80))
              : (tokens?.surface ?? scheme.surface));
    final titleColor = highContrast
        ? scheme.onSurface
        : (enabled
              ? (tokens?.text ?? scheme.onSurface)
              : scheme.onSurfaceVariant);
    final subColor = highContrast
        ? scheme.onSurfaceVariant
        : (tokens?.mutedText ?? scheme.onSurfaceVariant);
    final card = DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(16),
        gradient: selected && !highContrast
            ? LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [primaryColor, accentColor],
              )
            : null,
        color: selected && !highContrast
            ? null
            : (selected ? scheme.primary : scheme.outlineVariant),
        boxShadow: selected && !highContrast
            ? [
                BoxShadow(
                  color: primaryColor.withAlpha(88),
                  blurRadius: 16,
                  offset: const Offset(0, 5),
                ),
              ]
            : null,
      ),
      child: Padding(
        padding: EdgeInsets.all(selected ? 2 : 1),
        child: Material(
          color: surfaceColor,
          borderRadius: BorderRadius.circular(selected ? 14 : 15),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: enabled ? onTap : null,
            child: Padding(
              padding: const EdgeInsets.all(10),
              child: Row(
                children: [
                  if (themePreview != null) ...[
                    ThemeArtworkPreview(
                      theme: themePreview!,
                      width: 108,
                      height: 58,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    const SizedBox(width: 12),
                  ] else if (leadingIcon != null) ...[
                    Container(
                      width: 52,
                      height: 52,
                      decoration: BoxDecoration(
                        color: scheme.surfaceContainerHighest,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Icon(leadingIcon, color: scheme.primary),
                    ),
                    const SizedBox(width: 12),
                  ],
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          title,
                          style: TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w700,
                            color: titleColor,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          subtitle,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 12,
                            color: subColor,
                          ),
                        ),
                        if (tokens != null) ...[
                          const SizedBox(height: 6),
                          ThemePaletteDots(tokens: tokens!),
                        ],
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  _SelectionIndicator(
                    selected: selected,
                    activeColor: primaryColor,
                    activeOnColor: tokens?.primaryContrast ?? scheme.onPrimary,
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
    return Semantics(
      button: true,
      selected: selected,
      enabled: enabled,
      child: AnimatedScale(
        scale: selected && !reduceMotion && !highContrast ? 1.012 : 1.0,
        duration: reduceMotion
            ? Duration.zero
            : const Duration(milliseconds: 160),
        child: card,
      ),
    );
  }
}

class _ThemeGridCard extends StatelessWidget {
  const _ThemeGridCard({
    super.key,
    required this.indexLabel,
    required this.theme,
    required this.selected,
    required this.isDark,
    required this.onTap,
  });

  final String indexLabel;
  final AppThemeItem theme;
  final bool selected;
  final bool isDark;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final highContrast = MediaQuery.highContrastOf(context);
    final reduceMotion = MediaQuery.disableAnimationsOf(context);
    final tokens = isDark ? theme.palette.dark : theme.palette.light;
    final cardSurface = highContrast ? scheme.surface : tokens.surface;
    final titleColor = highContrast ? scheme.onSurface : tokens.text;
    final subColor = highContrast
        ? scheme.onSurfaceVariant
        : tokens.mutedText;

    final card = DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(16),
        gradient: selected && !highContrast
            ? LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [tokens.primary, tokens.accent],
              )
            : null,
        color: selected && !highContrast
            ? null
            : (selected ? scheme.primary : scheme.outlineVariant),
        boxShadow: selected && !highContrast
            ? [
                BoxShadow(
                  color: tokens.primary.withAlpha(96),
                  blurRadius: 18,
                  offset: const Offset(0, 6),
                ),
              ]
            : null,
      ),
      child: Padding(
        padding: EdgeInsets.all(selected ? 2.2 : 1),
        child: Material(
          color: cardSurface,
          borderRadius: BorderRadius.circular(selected ? 13.8 : 15),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: onTap,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Stack(
                  children: [
                    ThemeArtworkPreview(
                      theme: theme,
                      width: double.infinity,
                      height: 98,
                      borderRadius: BorderRadius.zero,
                    ),
                    Positioned(
                      top: 8,
                      left: 8,
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 7,
                          vertical: 2,
                        ),
                        decoration: BoxDecoration(
                          color: const Color(0xC2020617),
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: Text(
                          indexLabel,
                          style: const TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                            color: Colors.white,
                            fontFeatures: [FontFeature.tabularFigures()],
                          ),
                        ),
                      ),
                    ),
                    Positioned(
                      right: 8,
                      bottom: 8,
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 6,
                          vertical: 4,
                        ),
                        decoration: BoxDecoration(
                          color: const Color(0xEBFFFFFF),
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: ThemePaletteDots(tokens: tokens, size: 9.5),
                      ),
                    ),
                  ],
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(11, 10, 11, 11),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.center,
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              theme.name,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w700,
                                color: titleColor,
                              ),
                            ),
                            if (theme.tagline.isNotEmpty) ...[
                              const SizedBox(height: 2),
                              Text(
                                theme.tagline,
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  fontSize: 12,
                                  height: 1.3,
                                  color: subColor,
                                ),
                              ),
                            ],
                          ],
                        ),
                      ),
                      const SizedBox(width: 8),
                      _SelectionIndicator(
                        selected: selected,
                        activeColor: tokens.primary,
                        activeOnColor: tokens.primaryContrast,
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );

    return Semantics(
      button: true,
      selected: selected,
      child: AnimatedScale(
        scale: selected && !reduceMotion && !highContrast ? 1.022 : 1.0,
        duration: reduceMotion
            ? Duration.zero
            : const Duration(milliseconds: 160),
        child: card,
      ),
    );
  }
}

class _SelectionIndicator extends StatelessWidget {
  const _SelectionIndicator({
    required this.selected,
    this.activeColor,
    this.activeOnColor,
  });

  final bool selected;
  final Color? activeColor;
  final Color? activeOnColor;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final fill = activeColor ?? scheme.primary;
    final checkColor = activeOnColor ?? scheme.onPrimary;
    return Container(
      width: 22,
      height: 22,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: selected ? fill : Colors.transparent,
        border: Border.all(
          color: selected ? fill : scheme.outlineVariant,
          width: 1.8,
        ),
      ),
      child: selected
          ? Icon(Icons.check, size: 14, color: checkColor)
          : null,
    );
  }
}

class _DisplayModeSection extends StatelessWidget {
  const _DisplayModeSection({
    super.key,
    required this.current,
    required this.onChanged,
  });

  final ThemeMode current;
  final ValueChanged<ThemeMode> onChanged;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final vertical = MediaQuery.textScalerOf(context).scale(1) >= 1.5;
    final options = <(ThemeMode, String, IconData)>[
      (ThemeMode.light, context.l10n.lightTheme, Icons.light_mode_outlined),
      (ThemeMode.dark, context.l10n.darkTheme, Icons.dark_mode_outlined),
      (
        ThemeMode.system,
        context.l10n.themeModeSystemLong,
        Icons.brightness_auto_outlined,
      ),
    ];
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: scheme.surfaceContainerHighest.withAlpha(90),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: scheme.outlineVariant),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            context.l10n.themeDisplayMode,
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w700,
              color: scheme.onSurface,
            ),
          ),
          const SizedBox(height: 8),
          Flex(
            direction: vertical ? Axis.vertical : Axis.horizontal,
            children: [
              for (var i = 0; i < options.length; i++) ...[
                if (i > 0) const SizedBox(width: 6, height: 6),
                Flexible(
                  flex: vertical ? 0 : 1,
                  child: _ModePill(
                    label: options[i].$2,
                    icon: options[i].$3,
                    selected: current == options[i].$1,
                    onTap: () => onChanged(options[i].$1),
                  ),
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }
}

class _ModePill extends StatelessWidget {
  const _ModePill({
    required this.label,
    required this.icon,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final IconData icon;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Semantics(
      button: true,
      selected: selected,
      child: Material(
        color: selected ? scheme.primary : scheme.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(
            color: selected ? scheme.primary : scheme.outlineVariant,
          ),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 46),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                mainAxisSize: MainAxisSize.max,
                children: [
                  Icon(
                    icon,
                    size: 16,
                    color: selected
                        ? scheme.onPrimary
                        : scheme.onSurfaceVariant,
                  ),
                  const SizedBox(width: 5),
                  Flexible(
                    child: Text(
                      label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                        color: selected
                            ? scheme.onPrimary
                            : scheme.onSurface,
                      ),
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

class _BackgroundMotionCard extends StatelessWidget {
  const _BackgroundMotionCard({
    super.key,
    required this.enabled,
    required this.reduceMotionActive,
    required this.onChanged,
  });

  final bool enabled;
  final bool reduceMotionActive;
  final ValueChanged<bool>? onChanged;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Material(
      color: scheme.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: scheme.outlineVariant),
      ),
      clipBehavior: Clip.antiAlias,
      child: SwitchListTile(
        key: const ValueKey('theme-picker-motion-switch'),
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
        title: Text(
          context.l10n.themeBackgroundMotion,
          style: TextStyle(
            fontSize: 14,
            fontWeight: FontWeight.w700,
            color: scheme.onSurface,
          ),
        ),
        subtitle: Text(
          reduceMotionActive
              ? context.l10n.themeMotionReducedBySystem
              : context.l10n.themeBackgroundMotionSubtitle,
          style: TextStyle(
            fontSize: 12,
            color: scheme.onSurfaceVariant,
          ),
        ),
        value: enabled,
        onChanged: onChanged,
      ),
    );
  }
}
