import 'dart:math' as math;

import 'package:flutter/material.dart';

/// Computes WCAG 2.1 contrast ratio between two colours.
double contrastRatio(Color a, Color b) {
  final la = a.computeLuminance();
  final lb = b.computeLuminance();
  return (math.max(la, lb) + 0.05) / (math.min(la, lb) + 0.05);
}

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
];

String? themeArtworkAsset(String artworkKey) =>
    bundledThemeArtworks[artworkKey.trim().toLowerCase()];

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
        accent: Color(0xFF15803D),
        surface: Color(0xFFFFFFFF),
        surfaceAlt: Color(0xFFFCE7F3),
        background: Color(0xFFFDF5F8),
        text: Color(0xFF1F1218),
        mutedText: Color(0xFF573847),
        border: Color(0xFF834C66),
      ),
      dark: ThemePaletteTokens(
        primary: Color(0xFFF9A8D4),
        primaryContrast: Color(0xFF1F0D16),
        accent: Color(0xFF4ADE80),
        surface: Color(0xFF271620),
        surfaceAlt: Color(0xFF36202C),
        background: Color(0xFF190E14),
        text: Color(0xFFFDF2F8),
        mutedText: Color(0xFFF3D5E3),
        border: Color(0xFFB5809C),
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
        primary: Color(0xFFB42318),
        primaryContrast: Color(0xFFFFFFFF),
        accent: Color(0xFFD97706),
        surface: Color(0xFFFFFFFF),
        surfaceAlt: Color(0xFFFEF3C7),
        background: Color(0xFFFDF8F2),
        text: Color(0xFF23140E),
        mutedText: Color(0xFF5C3D2E),
        border: Color(0xFF8A543B),
      ),
      dark: ThemePaletteTokens(
        primary: Color(0xFFFDBA74),
        primaryContrast: Color(0xFF23140E),
        accent: Color(0xFFFBBF24),
        surface: Color(0xFF291A15),
        surfaceAlt: Color(0xFF3A251E),
        background: Color(0xFF1A100D),
        text: Color(0xFFFFF7ED),
        mutedText: Color(0xFFF3D8C7),
        border: Color(0xFFB88770),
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
        accent: Color(0xFFCA8A04),
        surface: Color(0xFFFFFFFF),
        surfaceAlt: Color(0xFFDCFCE7),
        background: Color(0xFFF4FAF5),
        text: Color(0xFF0F2417),
        mutedText: Color(0xFF2E4D3B),
        border: Color(0xFF4B735B),
      ),
      dark: ThemePaletteTokens(
        primary: Color(0xFF86EFAC),
        primaryContrast: Color(0xFF0D2114),
        accent: Color(0xFFFACC15),
        surface: Color(0xFF15281D),
        surfaceAlt: Color(0xFF203829),
        background: Color(0xFF0D1912),
        text: Color(0xFFF0FDF4),
        mutedText: Color(0xFFCFEAD8),
        border: Color(0xFF7CA68D),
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
        primary: Color(0xFF0F766E),
        primaryContrast: Color(0xFFFFFFFF),
        accent: Color(0xFF0284C7),
        surface: Color(0xFFFFFFFF),
        surfaceAlt: Color(0xFFCCFBF1),
        background: Color(0xFFF2FAFA),
        text: Color(0xFF0B2229),
        mutedText: Color(0xFF284B52),
        border: Color(0xFF45737A),
      ),
      dark: ThemePaletteTokens(
        primary: Color(0xFF5EEAD4),
        primaryContrast: Color(0xFF082326),
        accent: Color(0xFF38BDF8),
        surface: Color(0xFF12292E),
        surfaceAlt: Color(0xFF1B3940),
        background: Color(0xFF0A191C),
        text: Color(0xFFF0FDFA),
        mutedText: Color(0xFFCBEAE8),
        border: Color(0xFF75A3AA),
      ),
    ),
    artworkKey: 'bien-xanh',
    motif: 'bien-xanh',
  ),
  AppThemeItem(
    key: 'xuan',
    name: 'Mùa xuân',
    tagline: 'Sắc hoa mai đào đón năm mới',
    order: 101,
    enabled: true,
    kind: 'SEASONAL',
    season: 'SPRING',
    palette: ThemePaletteSet(
      light: ThemePaletteTokens(
        primary: Color(0xFFBE123C),
        primaryContrast: Color(0xFFFFFFFF),
        accent: Color(0xFFEAB308),
        surface: Color(0xFFFFFFFF),
        surfaceAlt: Color(0xFFFFE4E6),
        background: Color(0xFFFFF5F6),
        text: Color(0xFF261016),
        mutedText: Color(0xFF5E3440),
        border: Color(0xFF8C4C5E),
      ),
      dark: ThemePaletteTokens(
        primary: Color(0xFFFDA4AF),
        primaryContrast: Color(0xFF260D13),
        accent: Color(0xFFFDE047),
        surface: Color(0xFF2A151B),
        surfaceAlt: Color(0xFF3B1F27),
        background: Color(0xFF1B0D11),
        text: Color(0xFFFFF1F2),
        mutedText: Color(0xFFF7D4DA),
        border: Color(0xFFBC808F),
      ),
    ),
    artworkKey: 'xuan',
    motif: 'xuan',
  ),
  AppThemeItem(
    key: 'ha',
    name: 'Mùa hạ',
    tagline: 'Nắng hè rực rỡ và sắc xanh tươi mát',
    order: 102,
    enabled: true,
    kind: 'SEASONAL',
    season: 'SUMMER',
    palette: ThemePaletteSet(
      light: ThemePaletteTokens(
        primary: Color(0xFF0369A1),
        primaryContrast: Color(0xFFFFFFFF),
        accent: Color(0xFFEA580C),
        surface: Color(0xFFFFFFFF),
        surfaceAlt: Color(0xFFE0F2FE),
        background: Color(0xFFF2F9FD),
        text: Color(0xFF0C1E2B),
        mutedText: Color(0xFF2B4A5E),
        border: Color(0xFF47728C),
      ),
      dark: ThemePaletteTokens(
        primary: Color(0xFF7DD3FC),
        primaryContrast: Color(0xFF082030),
        accent: Color(0xFFFB923C),
        surface: Color(0xFF132635),
        surfaceAlt: Color(0xFF1D3547),
        background: Color(0xFF0B1822),
        text: Color(0xFFF0F9FF),
        mutedText: Color(0xFFCDE7F7),
        border: Color(0xFF7CA4BD),
      ),
    ),
    artworkKey: 'ha',
    motif: 'ha',
  ),
  AppThemeItem(
    key: 'thu',
    name: 'Mùa thu',
    tagline: 'Lá thu vàng nhẹ và chiều gió mát',
    order: 103,
    enabled: true,
    kind: 'SEASONAL',
    season: 'AUTUMN',
    palette: ThemePaletteSet(
      light: ThemePaletteTokens(
        primary: Color(0xFF9A3412),
        primaryContrast: Color(0xFFFFFFFF),
        accent: Color(0xFFD97706),
        surface: Color(0xFFFFFFFF),
        surfaceAlt: Color(0xFFFEF3C7),
        background: Color(0xFFFDFAF2),
        text: Color(0xFF24160A),
        mutedText: Color(0xFF5A3F26),
        border: Color(0xFF87613B),
      ),
      dark: ThemePaletteTokens(
        primary: Color(0xFFFCD34D),
        primaryContrast: Color(0xFF24160A),
        accent: Color(0xFFFB923C),
        surface: Color(0xFF281D12),
        surfaceAlt: Color(0xFF38291A),
        background: Color(0xFF1A120B),
        text: Color(0xFFFFFBEB),
        mutedText: Color(0xFFF3E2C4),
        border: Color(0xFFB5946F),
      ),
    ),
    artworkKey: 'thu',
    motif: 'thu',
  ),
  AppThemeItem(
    key: 'dong',
    name: 'Mùa đông',
    tagline: 'Xanh sương sớm dịu nhẹ, tập trung',
    order: 104,
    enabled: true,
    kind: 'SEASONAL',
    season: 'WINTER',
    palette: ThemePaletteSet(
      light: ThemePaletteTokens(
        primary: Color(0xFF1D4ED8),
        primaryContrast: Color(0xFFFFFFFF),
        accent: Color(0xFF0284C7),
        surface: Color(0xFFFFFFFF),
        surfaceAlt: Color(0xFFDBEAFE),
        background: Color(0xFFF4F8FD),
        text: Color(0xFF0F1B2E),
        mutedText: Color(0xFF314766),
        border: Color(0xFF4E6B94),
      ),
      dark: ThemePaletteTokens(
        primary: Color(0xFF93C5FD),
        primaryContrast: Color(0xFF0D1B30),
        accent: Color(0xFF38BDF8),
        surface: Color(0xFF162438),
        surfaceAlt: Color(0xFF20334E),
        background: Color(0xFF0C1524),
        text: Color(0xFFEFF6FF),
        mutedText: Color(0xFFD0E3FA),
        border: Color(0xFF809CC2),
      ),
    ),
    artworkKey: 'dong',
    motif: 'dong',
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
