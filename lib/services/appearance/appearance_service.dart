import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import '../../core/app_theme_models.dart';
import '../api/api_client.dart';

class AppearanceService {
  AppearanceService({ApiClient? apiClient})
    : _api = apiClient ?? ApiClient.instance;

  static const cacheKey = 'signvoice_appearance_cache_v1';
  static const prefsKey = 'signvoice_theme_prefs_v1';

  final ApiClient _api;

  Future<AppearanceConfig> fetchAppearance() async {
    final response = await _api.get('/appearance', requiresAuth: false);
    final raw = response['data'] ?? response;
    if (raw is! Map) return builtInAppearanceConfig;
    final config = AppearanceConfig.fromJson(Map<String, dynamic>.from(raw));
    await saveCachedAppearance(config);
    return config;
  }

  static Future<AppearanceConfig> loadCachedAppearance() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(cacheKey);
      if (raw == null || raw.isEmpty) return builtInAppearanceConfig;
      final decoded = jsonDecode(raw);
      if (decoded is! Map) return builtInAppearanceConfig;
      return AppearanceConfig.fromJson(Map<String, dynamic>.from(decoded));
    } catch (_) {
      return builtInAppearanceConfig;
    }
  }

  static Future<void> saveCachedAppearance(AppearanceConfig config) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(cacheKey, jsonEncode(config.toJson()));
    } catch (_) {
      // Cache persistence is best-effort.
    }
  }

  static Future<Map<String, dynamic>> loadLocalThemePrefs() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(prefsKey);
      if (raw == null || raw.isEmpty) return {};
      final decoded = jsonDecode(raw);
      if (decoded is! Map) return {};
      return Map<String, dynamic>.from(decoded);
    } catch (_) {
      return {};
    }
  }

  static Future<void> saveLocalThemePrefs({
    required String themeKey,
    required String themeMode,
    required bool backgroundMotion,
  }) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(
        prefsKey,
        jsonEncode({
          'themeKey': themeKey,
          'theme': themeMode,
          'backgroundMotion': backgroundMotion,
        }),
      );
    } catch (_) {
      // Local device preference cache is optional.
    }
  }
}
