import 'dart:math' as math;

import 'package:flutter/material.dart';

/// Computes WCAG 2.1 contrast ratio between two colours.
double contrastRatio(Color a, Color b) {
  final la = a.computeLuminance();
  final lb = b.computeLuminance();
  return (math.max(la, lb) + 0.05) / (math.min(la, lb) + 0.05);
}

const double kPrimaryGradientMinContrast = 4.7;
const int kPrimaryGradientSampleSteps = 64;

/// Samples sRGB stops along [from] -> [to] (inclusive of both endpoints) and
/// returns the minimum WCAG contrast ratio against [label].
double minGradientContrastRatio(
  Color from,
  Color to,
  Color label, {
  int steps = kPrimaryGradientSampleSteps,
}) {
  final intervals = steps < 1 ? 1 : steps;
  final a = from.toARGB32();
  final b = to.toARGB32();
  final r1 = (a >> 16) & 0xFF;
  final g1 = (a >> 8) & 0xFF;
  final b1 = a & 0xFF;
  final r2 = (b >> 16) & 0xFF;
  final g2 = (b >> 8) & 0xFF;
  final b2 = b & 0xFF;
  var minRatio = double.infinity;
  for (var i = 0; i <= intervals; i++) {
    final t = i / intervals;
    final sample = Color.fromARGB(
      255,
      (r1 + (r2 - r1) * t).round().clamp(0, 255),
      (g1 + (g2 - g1) * t).round().clamp(0, 255),
      (b1 + (b2 - b1) * t).round().clamp(0, 255),
    );
    final ratio = contrastRatio(label, sample);
    if (ratio < minRatio) minRatio = ratio;
  }
  return minRatio;
}

/// Returns true only when [label] maintains at least [minRatio] across the
/// full sRGB gradient from [primary] to [accent].
bool isPrimaryGradientSafe({
  required Color primary,
  required Color accent,
  required Color label,
  double minRatio = kPrimaryGradientMinContrast,
  int steps = kPrimaryGradientSampleSteps,
}) => minGradientContrastRatio(primary, accent, label, steps: steps) >= minRatio;

/// Returns [preferred] when its contrast against [background] meets [minRatio],
/// otherwise returns [fallback].
Color accessibleColorOn(
  Color preferred,
  Color background, {
  required Color fallback,
  double minRatio = 4.5,
}) => contrastRatio(preferred, background) >= minRatio ? preferred : fallback;

Color? tryParseHexColor(Object? raw) {
  if (raw is! String) return null;
  final hex = raw.trim().replaceFirst('#', '');
  if (hex.length == 6) {
    final value = int.tryParse('FF$hex', radix: 16);
    return value == null ? null : Color(value);
  }
  if (hex.length == 8) {
    final value = int.tryParse(hex, radix: 16);
    return value == null ? null : Color(value);
  }
  return null;
}

String toHexColor(Color color) {
  final rgb = color.toARGB32() & 0x00FFFFFF;
  return '#${rgb.toRadixString(16).padLeft(6, '0').toUpperCase()}';
}

class ThemePaletteTokens {
  const ThemePaletteTokens({
    required this.primary,
    required this.primaryContrast,
    required this.accent,
    required this.surface,
    required this.surfaceAlt,
    required this.background,
    required this.text,
    required this.mutedText,
    required this.border,
  });

  final Color primary;
  final Color primaryContrast;
  final Color accent;
  final Color surface;
  final Color surfaceAlt;
  final Color background;
  final Color text;
  final Color mutedText;
  final Color border;

  factory ThemePaletteTokens.fromJson(
    Map<String, dynamic>? json, {
    required ThemePaletteTokens fallback,
  }) {
    if (json == null) return fallback;
    Color pick(String key, String compactKey, Color fallbackColor) =>
        tryParseHexColor(json[key] ?? json[compactKey]) ?? fallbackColor;
    return ThemePaletteTokens(
      primary: pick('primary', 'p', fallback.primary),
      primaryContrast: pick('primaryContrast', 'pc', fallback.primaryContrast),
      accent: pick('accent', 'a', fallback.accent),
      surface: pick('surface', 's', fallback.surface),
      surfaceAlt: pick('surfaceAlt', 'sa', fallback.surfaceAlt),
      background: pick('background', 'bg', fallback.background),
      text: pick('text', 't', fallback.text),
      mutedText: pick('mutedText', 'mt', fallback.mutedText),
      border: pick('border', 'b', fallback.border),
    );
  }

  Map<String, String> toJson() => {
    'primary': toHexColor(primary),
    'primaryContrast': toHexColor(primaryContrast),
    'accent': toHexColor(accent),
    'surface': toHexColor(surface),
    'surfaceAlt': toHexColor(surfaceAlt),
    'background': toHexColor(background),
    'text': toHexColor(text),
    'mutedText': toHexColor(mutedText),
    'border': toHexColor(border),
  };

  /// Matches THEMEBE contrast contract:
  /// - text & mutedText on surface, surfaceAlt, background >= 4.5
  /// - primaryContrast on primary >= 4.5
  /// - primary and border on surface, surfaceAlt, background >= 3.0
  bool get meetsWcagAA =>
      contrastRatio(text, surface) >= 4.5 &&
      contrastRatio(text, background) >= 4.5 &&
      contrastRatio(text, surfaceAlt) >= 4.5 &&
      contrastRatio(mutedText, surface) >= 4.5 &&
      contrastRatio(mutedText, background) >= 4.5 &&
      contrastRatio(mutedText, surfaceAlt) >= 4.5 &&
      contrastRatio(primaryContrast, primary) >= 4.5 &&
      contrastRatio(primary, surface) >= 3.0 &&
      contrastRatio(primary, background) >= 3.0 &&
      contrastRatio(primary, surfaceAlt) >= 3.0 &&
      contrastRatio(border, surface) >= 3.0 &&
      contrastRatio(border, background) >= 3.0 &&
      contrastRatio(border, surfaceAlt) >= 3.0;

  @override
  bool operator ==(Object other) =>
      other is ThemePaletteTokens &&
      primary == other.primary &&
      primaryContrast == other.primaryContrast &&
      accent == other.accent &&
      surface == other.surface &&
      surfaceAlt == other.surfaceAlt &&
      background == other.background &&
      text == other.text &&
      mutedText == other.mutedText &&
      border == other.border;

  @override
  int get hashCode => Object.hash(
    primary,
    primaryContrast,
    accent,
    surface,
    surfaceAlt,
    background,
    text,
    mutedText,
    border,
  );
}

class ThemePaletteSet {
  const ThemePaletteSet({required this.light, required this.dark});

  final ThemePaletteTokens light;
  final ThemePaletteTokens dark;

  factory ThemePaletteSet.fromJson(
    Map<String, dynamic>? json, {
    required ThemePaletteSet fallback,
  }) => ThemePaletteSet(
    light: ThemePaletteTokens.fromJson(
      (json?['light'] as Map?)?.cast<String, dynamic>(),
      fallback: fallback.light,
    ),
    dark: ThemePaletteTokens.fromJson(
      (json?['dark'] as Map?)?.cast<String, dynamic>(),
      fallback: fallback.dark,
    ),
  );

  Map<String, dynamic> toJson() => {
    'light': light.toJson(),
    'dark': dark.toJson(),
  };

  @override
  bool operator ==(Object other) =>
      other is ThemePaletteSet && light == other.light && dark == other.dark;

  @override
  int get hashCode => Object.hash(light, dark);
}

class AppThemeItem {
  const AppThemeItem({
    required this.key,
    required this.name,
    required this.tagline,
    required this.order,
    required this.enabled,
    required this.kind,
    this.season,
    required this.palette,
    required this.artworkKey,
    required this.motif,
  });

  final String key;
  final String name;
  final String tagline;
  final int order;
  final bool enabled;
  final String kind; // 'STANDARD' | 'SEASONAL'
  final String? season; // 'SPRING' | 'SUMMER' | 'AUTUMN' | 'WINTER'
  final ThemePaletteSet palette;
  final String artworkKey;
  final String motif;

  bool get isDefault => key == 'default';
  bool get isSeasonal => kind == 'SEASONAL';

  factory AppThemeItem.fromJson(Map<String, dynamic> json) {
    final key = '${json['key'] ?? ''}'.trim();
    final builtin = builtInThemeByKey(key) ?? builtInDefaultTheme;
    final rawKind = '${json['kind'] ?? builtin.kind}'.toUpperCase();
    final rawSeason = json['season'] is String
        ? (json['season'] as String).trim().toUpperCase()
        : null;
    return AppThemeItem(
      key: key.isEmpty ? builtin.key : key,
      name: '${json['name'] ?? builtin.name}'.trim().isEmpty
          ? builtin.name
          : '${json['name']}'.trim(),
      tagline: '${json['tagline'] ?? builtin.tagline}'.trim(),
      order: (json['order'] as num?)?.toInt() ?? builtin.order,
      enabled: json['enabled'] != false,
      kind: rawKind == 'SEASONAL' ? 'SEASONAL' : 'STANDARD',
      season:
          const {'SPRING', 'SUMMER', 'AUTUMN', 'WINTER'}.contains(rawSeason)
          ? rawSeason
          : null,
      palette: ThemePaletteSet.fromJson(
        (json['palette'] as Map?)?.cast<String, dynamic>(),
        fallback: builtin.palette,
      ),
      artworkKey: '${json['artworkKey'] ?? builtin.artworkKey}'.trim().isEmpty
          ? builtin.artworkKey
          : '${json['artworkKey']}'.trim(),
      motif: '${json['motif'] ?? builtin.motif}'.trim().isEmpty
          ? 'none'
          : '${json['motif']}'.trim(),
    );
  }

  Map<String, dynamic> toJson() => {
    'key': key,
    'name': name,
    'tagline': tagline,
    'order': order,
    'enabled': enabled,
    'kind': kind,
    'season': season,
    'palette': palette.toJson(),
    'artworkKey': artworkKey,
    'motif': motif,
  };
}

class AppearanceConfig {
  const AppearanceConfig({
    required this.themes,
    required this.seasonalEnabled,
    this.activeSeasonalThemeKey,
    this.defaultThemeKey = 'default',
    this.season,
    this.resolvedSeasonalThemeKey,
    this.resolvedSeasonalTheme,
  });

  final List<AppThemeItem> themes;
  final bool seasonalEnabled;
  final String? activeSeasonalThemeKey;
  final String defaultThemeKey;
  final String? season;
  final String? resolvedSeasonalThemeKey;
  final AppThemeItem? resolvedSeasonalTheme;

  List<AppThemeItem> get enabledStandardThemes =>
      themes
          .where((item) => item.enabled && !item.isSeasonal && !item.isDefault)
          .toList()
        ..sort((a, b) {
          final orderCmp = a.order.compareTo(b.order);
          return orderCmp != 0 ? orderCmp : a.key.compareTo(b.key);
        });

  /// Configured enabled STANDARD default theme, then built-in `default`.
  AppThemeItem get defaultTheme =>
      themes
          .where(
            (t) =>
                t.key == defaultThemeKey && t.enabled && !t.isSeasonal,
          )
          .firstOrNull ??
      themes
          .where((t) => t.key == 'default' && t.enabled && !t.isSeasonal)
          .firstOrNull ??
      builtInDefaultTheme;

  factory AppearanceConfig.fromJson(Map<String, dynamic> json) {
    final rawThemes = (json['themes'] as List?) ?? const [];
    final parsed = <AppThemeItem>[];
    for (final entry in rawThemes) {
      if (entry is Map) {
        parsed.add(AppThemeItem.fromJson(Map<String, dynamic>.from(entry)));
      }
    }
    final themes = parsed.isEmpty ? builtInThemes : parsed;
    final seasonal = (json['seasonal'] as Map?)?.cast<String, dynamic>();
    final site = (json['siteAppearance'] as Map?)?.cast<String, dynamic>();
    final seasonalEnabled =
        json['seasonalEnabled'] == true ||
        seasonal?['enabled'] == true ||
        site?['seasonalEnabled'] == true;
    final activeSeasonalKey =
        (json['activeSeasonalThemeKey'] ??
                seasonal?['activeSeasonalThemeKey'] ??
                seasonal?['activeThemeKey'] ??
                site?['activeSeasonalThemeKey'])
            as String?;
    final defaultKey =
        (json['defaultThemeKey'] ?? site?['defaultThemeKey'] ?? 'default')
            as String;
    final seasonStr = json['season'] as String?;
    final resolvedKey =
        (json['resolvedSeasonalThemeKey'] ??
                seasonal?['resolvedSeasonalThemeKey'] ??
                seasonal?['resolvedThemeKey'])
            as String?;
    final rawResolved =
        json['resolvedSeasonalTheme'] ??
        seasonal?['resolvedTheme'] ??
        seasonal?['theme'];
    final resolvedSeasonal = rawResolved is Map
        ? AppThemeItem.fromJson(Map<String, dynamic>.from(rawResolved))
        : null;
    return AppearanceConfig(
      themes: themes,
      seasonalEnabled: seasonalEnabled,
      activeSeasonalThemeKey: activeSeasonalKey?.trim().isEmpty == true
          ? null
          : activeSeasonalKey?.trim(),
      defaultThemeKey: defaultKey.trim().isEmpty ? 'default' : defaultKey.trim(),
      season: seasonStr?.trim().isEmpty == true
          ? null
          : seasonStr?.trim().toUpperCase(),
      resolvedSeasonalThemeKey: resolvedKey?.trim().isEmpty == true
          ? null
          : resolvedKey?.trim(),
      resolvedSeasonalTheme: resolvedSeasonal,
    );
  }

  Map<String, dynamic> toJson() => {
    'themes': themes.map((t) => t.toJson()).toList(),
    'seasonalEnabled': seasonalEnabled,
    'activeSeasonalThemeKey': activeSeasonalThemeKey,
    'defaultThemeKey': defaultThemeKey,
    if (season != null) 'season': season,
    if (resolvedSeasonalThemeKey != null)
      'resolvedSeasonalThemeKey': resolvedSeasonalThemeKey,
    if (resolvedSeasonalTheme != null)
      'resolvedSeasonalTheme': resolvedSeasonalTheme!.toJson(),
  };
}

/// Returns the current season in Asia/Ho_Chi_Minh (UTC+7).
String currentVietnamSeason([DateTime? now]) {
  final vn = (now ?? DateTime.now()).toUtc().add(const Duration(hours: 7));
  return switch (vn.month) {
    >= 3 && <= 5 => 'SPRING',
    >= 6 && <= 8 => 'SUMMER',
    >= 9 && <= 11 => 'AUTUMN',
    _ => 'WINTER',
  };
}

/// Resolves the active seasonal theme if seasonal theming is enabled.
///
/// Matches THEMEBE contract:
/// - If seasonal is disabled -> null.
/// - If `resolvedSeasonalTheme` / `resolvedSeasonalThemeKey` is provided and enabled -> use it.
/// - If `activeSeasonalThemeKey` is pinned (non-null): return that exact theme if enabled,
///   otherwise return null (a pinned disabled/deleted seasonal falls to default, NOT another season).
/// - If `activeSeasonalThemeKey` is null (automatic): resolve by Asia/Ho_Chi_Minh month
///   (tie-break by `order` then `key`).
AppThemeItem? resolveSeasonalTheme(
  AppearanceConfig config, {
  DateTime? now,
}) {
  if (!config.seasonalEnabled) return null;
  final provided = config.resolvedSeasonalTheme;
  if (provided != null && provided.enabled) return provided;
  final resolvedKey = config.resolvedSeasonalThemeKey;
  if (resolvedKey != null && resolvedKey.isNotEmpty) {
    final byResolved = config.themes
        .where((t) => t.key == resolvedKey && t.enabled)
        .firstOrNull;
    if (byResolved != null) return byResolved;
  }
  final pinnedKey = config.activeSeasonalThemeKey;
  if (pinnedKey != null && pinnedKey.isNotEmpty) {
    return config.themes
        .where((t) => t.key == pinnedKey && t.enabled)
        .firstOrNull;
  }
  final season = now != null
      ? currentVietnamSeason(now)
      : (config.season ?? currentVietnamSeason());
  final candidates = config.themes
      .where((t) => t.enabled && t.isSeasonal && t.season == season)
      .toList()
    ..sort((a, b) {
      final orderCmp = a.order.compareTo(b.order);
      return orderCmp != 0 ? orderCmp : a.key.compareTo(b.key);
    });
  return candidates.firstOrNull;
}

/// Resolves the effective theme for the user.
///
/// Rules:
/// 1. OS high-contrast overrides decorative colours -> built-in default.
/// 2. `'default'` -> configured enabled STANDARD default, then built-in default.
/// 3. `'seasonal'` -> resolved seasonal theme when enabled, else default.
/// 4. Named theme key -> that theme if enabled; if missing, disabled, or deleted,
///    falls back to active seasonal theme, else configured default, else built-in default.
AppThemeItem resolveActiveTheme(
  AppearanceConfig config,
  String userThemeKey, {
  bool highContrastOverride = false,
  DateTime? now,
}) {
  if (highContrastOverride) return builtInDefaultTheme;
  final key = userThemeKey.trim();
  if (key.isEmpty || key == 'default') return config.defaultTheme;
  if (key == 'seasonal') {
    return resolveSeasonalTheme(config, now: now) ?? config.defaultTheme;
  }
  final exact = config.themes
      .where((t) => t.key == key && t.enabled)
      .firstOrNull;
  if (exact != null) return exact;
  return resolveSeasonalTheme(config, now: now) ?? config.defaultTheme;
}

/// Canonical bundled SVG artwork IDs shared with THEMEBE & THEMEWEB.
const List<String> bundledThemeArtworkKeys = [
  'default',
  'sen-hong',
  'den-long',
  'ruong-bac-thang',
  'bien-xanh',
  'xuan',
  'ha',
  'thu',
  'dong',
  'trang-ram',
  'ca-phe',
  'rung-tre',
  'bang-lang',
  'dieu-giay',
  'vinh-da',
  'dem-sao',
  'hoa-mai',
];

const Map<String, String> bundledThemeArtworks = {
  'default': 'assets/themes/default.svg',
  'sen-hong': 'assets/themes/sen-hong.svg',
  'den-long': 'assets/themes/den-long.svg',
  'ruong-bac-thang': 'assets/themes/ruong-bac-thang.svg',
  'bien-xanh': 'assets/themes/bien-xanh.svg',
  'xuan': 'assets/themes/xuan.svg',
  'ha': 'assets/themes/ha.svg',
  'thu': 'assets/themes/thu.svg',
  'dong': 'assets/themes/dong.svg',
  'trang-ram': 'assets/themes/trang-ram.svg',
  'ca-phe': 'assets/themes/ca-phe.svg',
  'rung-tre': 'assets/themes/rung-tre.svg',
  'bang-lang': 'assets/themes/bang-lang.svg',
  'dieu-giay': 'assets/themes/dieu-giay.svg',
  'vinh-da': 'assets/themes/vinh-da.svg',
  'dem-sao': 'assets/themes/dem-sao.svg',
  'hoa-mai': 'assets/themes/hoa-mai.svg',
};

const List<String> bundledThemeMotifs = [
  'none',
  'default',
  'sen-hong',
  'den-long',
  'ruong-bac-thang',
  'bien-xanh',
  'xuan',
  'ha',
  'thu',
  'dong',
  'trang-ram',
  'ca-phe',
  'rung-tre',
  'bang-lang',
  'dieu-giay',
  'vinh-da',
  'dem-sao',
  'hoa-mai',
];

String? themeArtworkAsset(String artworkKey) =>
    bundledThemeArtworks[artworkKey.trim().toLowerCase()];

String? themeMotifAsset(String motif) {
  final safe = motif.trim().toLowerCase();
  if (safe.isEmpty || safe == 'none' || !bundledThemeMotifs.contains(safe)) {
    return null;
  }
  return 'assets/themes/motif-$safe.svg';
}

const AppThemeItem builtInDefaultTheme = AppThemeItem(
  key: 'default',
  name: 'Mặc định',
  tagline: 'Sắc màu quen thuộc của SignVoice',
  order: 0,
  enabled: true,
  kind: 'STANDARD',
  palette: ThemePaletteSet(
    light: ThemePaletteTokens(
      primary: Color(0xFF1E40AF),
      primaryContrast: Color(0xFFFFFFFF),
      accent: Color(0xFF0F766E),
      surface: Color(0xFFFFFFFF),
      surfaceAlt: Color(0xFFEFF6FF),
      background: Color(0xFFF8FAFC),
      text: Color(0xFF0F172A),
      mutedText: Color(0xFF334155),
      border: Color(0xFF64748B),
    ),
    dark: ThemePaletteTokens(
      primary: Color(0xFF93C5FD),
      primaryContrast: Color(0xFF0F172A),
      accent: Color(0xFF5EEAD4),
      surface: Color(0xFF1E293B),
      surfaceAlt: Color(0xFF293548),
      background: Color(0xFF0F172A),
      text: Color(0xFFF8FAFC),
      mutedText: Color(0xFFE2E8F0),
      border: Color(0xFF94A3B8),
    ),
  ),
  artworkKey: 'default',
  motif: 'none',
);

const List<AppThemeItem> builtInThemes = [
  builtInDefaultTheme,
  AppThemeItem(
    key: 'sen-hong',
    name: 'Sen hồng',
    tagline: 'Đầm sen thanh nhã, dịu mắt khi học',
    order: 1,
    enabled: true,
    kind: 'STANDARD',
    palette: ThemePaletteSet(
      light: ThemePaletteTokens(
        primary: Color(0xFF9D174D),
        primaryContrast: Color(0xFFFFFFFF),
        accent: Color(0xFF166534),
        surface: Color(0xFFFFF9FC),
        surfaceAlt: Color(0xFFFCE7F3),
        background: Color(0xFFFDF2F8),
        text: Color(0xFF260B17),
        mutedText: Color(0xFF592B40),
        border: Color(0xFF9D5276),
      ),
      dark: ThemePaletteTokens(
        primary: Color(0xFFF9A8D4),
        primaryContrast: Color(0xFF240615),
        accent: Color(0xFF86EFAC),
        surface: Color(0xFF1F0B17),
        surfaceAlt: Color(0xFF2A1020),
        background: Color(0xFF12060D),
        text: Color(0xFFFDF2F8),
        mutedText: Color(0xFFEBC5D9),
        border: Color(0xFFD49AB8),
      ),
    ),
    artworkKey: 'sen-hong',
    motif: 'sen-hong',
  ),
  AppThemeItem(
    key: 'den-long',
    name: 'Đèn lồng phố cổ',
    tagline: 'Sắc đèn ấm áp giữa phố đêm Hội An',
    order: 2,
    enabled: true,
    kind: 'STANDARD',
    palette: ThemePaletteSet(
      light: ThemePaletteTokens(
        primary: Color(0xFF991B1B),
        primaryContrast: Color(0xFFFFFFFF),
        accent: Color(0xFF92400E),
        surface: Color(0xFFFFFAFA),
        surfaceAlt: Color(0xFFFEE2E2),
        background: Color(0xFFFEF2F2),
        text: Color(0xFF261009),
        mutedText: Color(0xFF5C3122),
        border: Color(0xFFA45151),
      ),
      dark: ThemePaletteTokens(
        primary: Color(0xFFFCA5A5),
        primaryContrast: Color(0xFF2B0806),
        accent: Color(0xFFFCD34D),
        surface: Color(0xFF280E0E),
        surfaceAlt: Color(0xFF381515),
        background: Color(0xFF180707),
        text: Color(0xFFFFF5ED),
        mutedText: Color(0xFFEBD0C3),
        border: Color(0xFFD99B9B),
      ),
    ),
    artworkKey: 'den-long',
    motif: 'den-long',
  ),
  AppThemeItem(
    key: 'ruong-bac-thang',
    name: 'Ruộng bậc thang',
    tagline: 'Xanh lúa non và nắng vàng vùng cao',
    order: 3,
    enabled: true,
    kind: 'STANDARD',
    palette: ThemePaletteSet(
      light: ThemePaletteTokens(
        primary: Color(0xFF166534),
        primaryContrast: Color(0xFFFFFFFF),
        accent: Color(0xFF854D0E),
        surface: Color(0xFFFCFFF5),
        surfaceAlt: Color(0xFFECFCCB),
        background: Color(0xFFF7FEE7),
        text: Color(0xFF0C2214),
        mutedText: Color(0xFF2C4F38),
        border: Color(0xFF637B38),
      ),
      dark: ThemePaletteTokens(
        primary: Color(0xFF86EFAC),
        primaryContrast: Color(0xFF052110),
        accent: Color(0xFFFDE047),
        surface: Color(0xFF18230C),
        surfaceAlt: Color(0xFF223113),
        background: Color(0xFF0D1405),
        text: Color(0xFFF0FDF4),
        mutedText: Color(0xFFC6E6D0),
        border: Color(0xFFB0C787),
      ),
    ),
    artworkKey: 'ruong-bac-thang',
    motif: 'ruong-bac-thang',
  ),
  AppThemeItem(
    key: 'bien-xanh',
    name: 'Biển xanh',
    tagline: 'Gió biển trong lành, sắc ngọc dịu nhẹ',
    order: 4,
    enabled: true,
    kind: 'STANDARD',
    palette: ThemePaletteSet(
      light: ThemePaletteTokens(
        primary: Color(0xFF155E75),
        primaryContrast: Color(0xFFFFFFFF),
        accent: Color(0xFF1E40AF),
        surface: Color(0xFFF7FFFF),
        surfaceAlt: Color(0xFFCFFAFE),
        background: Color(0xFFECFEFF),
        text: Color(0xFF072026),
        mutedText: Color(0xFF284F58),
        border: Color(0xFF447E86),
      ),
      dark: ThemePaletteTokens(
        primary: Color(0xFF67E8F9),
        primaryContrast: Color(0xFF04232A),
        accent: Color(0xFF93C5FD),
        surface: Color(0xFF08252C),
        surfaceAlt: Color(0xFF10333C),
        background: Color(0xFF041519),
        text: Color(0xFFECFEFF),
        mutedText: Color(0xFFBDE3EB),
        border: Color(0xFF83C7D1),
      ),
    ),
    artworkKey: 'bien-xanh',
    motif: 'bien-xanh',
  ),
  AppThemeItem(
    key: 'xuan',
    name: 'Mùa xuân',
    tagline: 'Sắc hoa mai đào đón năm mới',
    order: 5,
    enabled: true,
    kind: 'SEASONAL',
    season: 'SPRING',
    palette: ThemePaletteSet(
      light: ThemePaletteTokens(
        primary: Color(0xFF166534),
        primaryContrast: Color(0xFFFFFFFF),
        accent: Color(0xFF9D174D),
        surface: Color(0xFFF8FFFA),
        surfaceAlt: Color(0xFFDCFCE7),
        background: Color(0xFFF0FDF4),
        text: Color(0xFF260B13),
        mutedText: Color(0xFF5C2C3A),
        border: Color(0xFF467C58),
      ),
      dark: ThemePaletteTokens(
        primary: Color(0xFF86EFAC),
        primaryContrast: Color(0xFF290710),
        accent: Color(0xFFF9A8D4),
        surface: Color(0xFF0D2415),
        surfaceAlt: Color(0xFF15321F),
        background: Color(0xFF06150B),
        text: Color(0xFFFFF1F3),
        mutedText: Color(0xFFECC6CF),
        border: Color(0xFF8AC9A0),
      ),
    ),
    artworkKey: 'xuan',
    motif: 'xuan',
  ),
  AppThemeItem(
    key: 'ha',
    name: 'Mùa hạ',
    tagline: 'Nắng hè rực rỡ và sắc xanh tươi mát',
    order: 6,
    enabled: true,
    kind: 'SEASONAL',
    season: 'SUMMER',
    palette: ThemePaletteSet(
      light: ThemePaletteTokens(
        primary: Color(0xFF075985),
        primaryContrast: Color(0xFFFFFFFF),
        accent: Color(0xFF9A3412),
        surface: Color(0xFFF8FCFF),
        surfaceAlt: Color(0xFFE0F2FE),
        background: Color(0xFFF0F9FF),
        text: Color(0xFF261107),
        mutedText: Color(0xFF5C3420),
        border: Color(0xFF4B7895),
      ),
      dark: ThemePaletteTokens(
        primary: Color(0xFF7DD3FC),
        primaryContrast: Color(0xFF290E04),
        accent: Color(0xFFFDBA74),
        surface: Color(0xFF0C202F),
        surfaceAlt: Color(0xFF132E41),
        background: Color(0xFF06121B),
        text: Color(0xFFFFF7ED),
        mutedText: Color(0xFFEBD0BD),
        border: Color(0xFF90BDDB),
      ),
    ),
    artworkKey: 'ha',
    motif: 'ha',
  ),
  AppThemeItem(
    key: 'thu',
    name: 'Mùa thu',
    tagline: 'Lá thu vàng nhẹ và chiều gió mát',
    order: 7,
    enabled: true,
    kind: 'SEASONAL',
    season: 'AUTUMN',
    palette: ThemePaletteSet(
      light: ThemePaletteTokens(
        primary: Color(0xFF9A3412),
        primaryContrast: Color(0xFFFFFFFF),
        accent: Color(0xFF854D0E),
        surface: Color(0xFFFFFCF8),
        surfaceAlt: Color(0xFFFFEDD5),
        background: Color(0xFFFFF7ED),
        text: Color(0xFF241407),
        mutedText: Color(0xFF573B20),
        border: Color(0xFF98673F),
      ),
      dark: ThemePaletteTokens(
        primary: Color(0xFFFDBA74),
        primaryContrast: Color(0xFF261403),
        accent: Color(0xFFFDE047),
        surface: Color(0xFF2B1809),
        surfaceAlt: Color(0xFF3B2310),
        background: Color(0xFF190D04),
        text: Color(0xFFFFFBEB),
        mutedText: Color(0xFFE8D6B7),
        border: Color(0xFFD4AB87),
      ),
    ),
    artworkKey: 'thu',
    motif: 'thu',
  ),
  AppThemeItem(
    key: 'dong',
    name: 'Mùa đông',
    tagline: 'Xanh sương sớm dịu nhẹ, tập trung',
    order: 8,
    enabled: true,
    kind: 'SEASONAL',
    season: 'WINTER',
    palette: ThemePaletteSet(
      light: ThemePaletteTokens(
        primary: Color(0xFF3730A3),
        primaryContrast: Color(0xFFFFFFFF),
        accent: Color(0xFF155E75),
        surface: Color(0xFFFAFBFF),
        surfaceAlt: Color(0xFFE0E7FF),
        background: Color(0xFFEEF2FF),
        text: Color(0xFF0C192E),
        mutedText: Color(0xFF2E4566),
        border: Color(0xFF6D71A5),
      ),
      dark: ThemePaletteTokens(
        primary: Color(0xFFC7D2FE),
        primaryContrast: Color(0xFF081933),
        accent: Color(0xFF67E8F9),
        surface: Color(0xFF151730),
        surfaceAlt: Color(0xFF202241),
        background: Color(0xFF0B0C1D),
        text: Color(0xFFEFF6FF),
        mutedText: Color(0xFFC5D9F2),
        border: Color(0xFFA9ADDB),
      ),
    ),
    artworkKey: 'dong',
    motif: 'dong',
  ),
  AppThemeItem(
    key: 'trang-ram',
    name: 'Trăng rằm',
    tagline: 'Đêm hội dưới ánh trăng',
    order: 9,
    enabled: true,
    kind: 'STANDARD',
    palette: ThemePaletteSet(
      light: ThemePaletteTokens(
        primary: Color(0xFF4338CA),
        primaryContrast: Color(0xFFFFFFFF),
        accent: Color(0xFFA16207),
        surface: Color(0xFFF8FAFF),
        surfaceAlt: Color(0xFFE0E7FF),
        background: Color(0xFFEEF2FF),
        text: Color(0xFF141136),
        mutedText: Color(0xFF393463),
        border: Color(0xFF63699E),
      ),
      dark: ThemePaletteTokens(
        primary: Color(0xFFA5B4FC),
        primaryContrast: Color(0xFF110E33),
        accent: Color(0xFFFDE68A),
        surface: Color(0xFF111735),
        surfaceAlt: Color(0xFF1A2247),
        background: Color(0xFF090C20),
        text: Color(0xFFEEF2FF),
        mutedText: Color(0xFFCBC9ED),
        border: Color(0xFFA0ACE0),
      ),
    ),
    artworkKey: 'trang-ram',
    motif: 'trang-ram',
  ),
  AppThemeItem(
    key: 'ca-phe',
    name: 'Cà phê sáng',
    tagline: 'Chút đậm đà buổi sớm',
    order: 10,
    enabled: true,
    kind: 'STANDARD',
    palette: ThemePaletteSet(
      light: ThemePaletteTokens(
        primary: Color(0xFF7C2D12),
        primaryContrast: Color(0xFFFFFFFF),
        accent: Color(0xFF57534E),
        surface: Color(0xFFFFFCF9),
        surfaceAlt: Color(0xFFF0E5DA),
        background: Color(0xFFFAF5F0),
        text: Color(0xFF21120B),
        mutedText: Color(0xFF52392D),
        border: Color(0xFF88705A),
      ),
      dark: ThemePaletteTokens(
        primary: Color(0xFFFDBA74),
        primaryContrast: Color(0xFF260F05),
        accent: Color(0xFFD6D3D1),
        surface: Color(0xFF271A12),
        surfaceAlt: Color(0xFF35251A),
        background: Color(0xFF170E09),
        text: Color(0xFFFBF3EB),
        mutedText: Color(0xFFE3CFC2),
        border: Color(0xFFC9AC93),
      ),
    ),
    artworkKey: 'ca-phe',
    motif: 'ca-phe',
  ),
  AppThemeItem(
    key: 'rung-tre',
    name: 'Rừng tre',
    tagline: 'Xanh mát bóng tre làng',
    order: 11,
    enabled: true,
    kind: 'STANDARD',
    palette: ThemePaletteSet(
      light: ThemePaletteTokens(
        primary: Color(0xFF146C34),
        primaryContrast: Color(0xFFFFFFFF),
        accent: Color(0xFF0F766E),
        surface: Color(0xFFF8FFFB),
        surfaceAlt: Color(0xFFDCFCE7),
        background: Color(0xFFF0FDF4),
        text: Color(0xFF0A2112),
        mutedText: Color(0xFF294D36),
        border: Color(0xFF497953),
      ),
      dark: ThemePaletteTokens(
        primary: Color(0xFF86EFAC),
        primaryContrast: Color(0xFF05210F),
        accent: Color(0xFF5EEAD4),
        surface: Color(0xFF0C2815),
        surfaceAlt: Color(0xFF15381F),
        background: Color(0xFF06170C),
        text: Color(0xFFECFDF3),
        mutedText: Color(0xFFC2E6D0),
        border: Color(0xFF8CC99A),
      ),
    ),
    artworkKey: 'rung-tre',
    motif: 'rung-tre',
  ),
  AppThemeItem(
    key: 'bang-lang',
    name: 'Bằng lăng tím',
    tagline: 'Tím biếc mùa hè sân trường',
    order: 12,
    enabled: true,
    kind: 'STANDARD',
    palette: ThemePaletteSet(
      light: ThemePaletteTokens(
        primary: Color(0xFF6D28D9),
        primaryContrast: Color(0xFFFFFFFF),
        accent: Color(0xFFBE185D),
        surface: Color(0xFFFDFAFF),
        surfaceAlt: Color(0xFFF3E8FF),
        background: Color(0xFFFAF5FF),
        text: Color(0xFF1C0D36),
        mutedText: Color(0xFF48326B),
        border: Color(0xFF8564A0),
      ),
      dark: ThemePaletteTokens(
        primary: Color(0xFFC4B5FD),
        primaryContrast: Color(0xFF1A0938),
        accent: Color(0xFFF9A8D4),
        surface: Color(0xFF211035),
        surfaceAlt: Color(0xFF2E1947),
        background: Color(0xFF130922),
        text: Color(0xFFF5F3FF),
        mutedText: Color(0xFFD8CCF2),
        border: Color(0xFFC4A0DF),
      ),
    ),
    artworkKey: 'bang-lang',
    motif: 'bang-lang',
  ),
  AppThemeItem(
    key: 'dieu-giay',
    name: 'Diều giấy',
    tagline: 'Bay cao trên đồng gió',
    order: 13,
    enabled: true,
    kind: 'STANDARD',
    palette: ThemePaletteSet(
      light: ThemePaletteTokens(
        primary: Color(0xFF0369A1),
        primaryContrast: Color(0xFFFFFFFF),
        accent: Color(0xFFC2410C),
        surface: Color(0xFFF9FDFF),
        surfaceAlt: Color(0xFFE0F2FE),
        background: Color(0xFFF0F9FF),
        text: Color(0xFF081E2E),
        mutedText: Color(0xFF294961),
        border: Color(0xFF4A7795),
      ),
      dark: ThemePaletteTokens(
        primary: Color(0xFF7DD3FC),
        primaryContrast: Color(0xFF061F30),
        accent: Color(0xFFFDBA74),
        surface: Color(0xFF0A2438),
        surfaceAlt: Color(0xFF12334A),
        background: Color(0xFF051522),
        text: Color(0xFFF0F9FF),
        mutedText: Color(0xFFC4DFEF),
        border: Color(0xFF8FC4E1),
      ),
    ),
    artworkKey: 'dieu-giay',
    motif: 'dieu-giay',
  ),
  AppThemeItem(
    key: 'vinh-da',
    name: 'Vịnh đá xanh',
    tagline: 'Núi đá giữa làn nước ngọc',
    order: 14,
    enabled: true,
    kind: 'STANDARD',
    palette: ThemePaletteSet(
      light: ThemePaletteTokens(
        primary: Color(0xFF046C4E),
        primaryContrast: Color(0xFFFFFFFF),
        accent: Color(0xFF334155),
        surface: Color(0xFFF7FFFB),
        surfaceAlt: Color(0xFFD1FAE5),
        background: Color(0xFFECFDF5),
        text: Color(0xFF062119),
        mutedText: Color(0xFF264D41),
        border: Color(0xFF457E67),
      ),
      dark: ThemePaletteTokens(
        primary: Color(0xFF6EE7B7),
        primaryContrast: Color(0xFF042419),
        accent: Color(0xFFCBD5E1),
        surface: Color(0xFF09281D),
        surfaceAlt: Color(0xFF11392A),
        background: Color(0xFF04170F),
        text: Color(0xFFECFDF5),
        mutedText: Color(0xFFBFE6D7),
        border: Color(0xFF87CBB0),
      ),
    ),
    artworkKey: 'vinh-da',
    motif: 'vinh-da',
  ),
  AppThemeItem(
    key: 'dem-sao',
    name: 'Đêm sao',
    tagline: 'Lấp lánh bầu trời quê',
    order: 15,
    enabled: true,
    kind: 'STANDARD',
    palette: ThemePaletteSet(
      light: ThemePaletteTokens(
        primary: Color(0xFF1E3A8A),
        primaryContrast: Color(0xFFFFFFFF),
        accent: Color(0xFFA16207),
        surface: Color(0xFFF9FBFF),
        surfaceAlt: Color(0xFFDBEAFE),
        background: Color(0xFFEFF6FF),
        text: Color(0xFF0A1530),
        mutedText: Color(0xFF2C3E66),
        border: Color(0xFF58769C),
      ),
      dark: ThemePaletteTokens(
        primary: Color(0xFF93C5FD),
        primaryContrast: Color(0xFF071533),
        accent: Color(0xFFFDE047),
        surface: Color(0xFF0B1934),
        surfaceAlt: Color(0xFF132647),
        background: Color(0xFF050D20),
        text: Color(0xFFEFF6FF),
        mutedText: Color(0xFFC4D6F2),
        border: Color(0xFF95B4E0),
      ),
    ),
    artworkKey: 'dem-sao',
    motif: 'dem-sao',
  ),
  AppThemeItem(
    key: 'hoa-mai',
    name: 'Hoa mai',
    tagline: 'Sắc vàng đón Tết',
    order: 16,
    enabled: true,
    kind: 'STANDARD',
    palette: ThemePaletteSet(
      light: ThemePaletteTokens(
        primary: Color(0xFF8F5305),
        primaryContrast: Color(0xFFFFFFFF),
        accent: Color(0xFFB91C1C),
        surface: Color(0xFFFFFEF7),
        surfaceAlt: Color(0xFFFEF9C3),
        background: Color(0xFFFEFCE8),
        text: Color(0xFF241304),
        mutedText: Color(0xFF573919),
        border: Color(0xFF8B762D),
      ),
      dark: ThemePaletteTokens(
        primary: Color(0xFFFDE047),
        primaryContrast: Color(0xFF241802),
        accent: Color(0xFFFCA5A5),
        surface: Color(0xFF2A2207),
        surfaceAlt: Color(0xFF3B300D),
        background: Color(0xFF191403),
        text: Color(0xFFFFFBEB),
        mutedText: Color(0xFFEBD9B2),
        border: Color(0xFFD4C16E),
      ),
    ),
    artworkKey: 'hoa-mai',
    motif: 'hoa-mai',
  ),
];

AppThemeItem? builtInThemeByKey(String key) {
  final normalized = key.trim().toLowerCase();
  for (final item in builtInThemes) {
    if (item.key == normalized) return item;
  }
  return null;
}

const AppearanceConfig builtInAppearanceConfig = AppearanceConfig(
  themes: builtInThemes,
  seasonalEnabled: true,
  defaultThemeKey: 'default',
);
