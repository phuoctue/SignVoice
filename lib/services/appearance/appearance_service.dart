import 'dart:async';
import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import '../../core/app_theme_models.dart';
import '../api/api_client.dart';

class AppearanceService {
  AppearanceService({ApiClient? apiClient})
    : _api = apiClient ?? ApiClient.instance;

  static const cacheKey = 'signvoice_appearance_cache_v1';
  static const accountPrefsKey = 'signvoice_account_theme_prefs_v1';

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

  static Future<Map<String, Map<String, dynamic>>>
  loadAccountThemePrefs() async {
    final pendingWrite = _accountPrefsWriteQueue;
    if (pendingWrite != null) {
      await pendingWrite.catchError((_) {});
    }
    return _readAccountThemePrefs();
  }

  static Future<Map<String, Map<String, dynamic>>>
  _readAccountThemePrefs() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(accountPrefsKey);
      if (raw == null || raw.isEmpty) return {};
      final decoded = jsonDecode(raw);
      if (decoded is! Map) return {};
      final result = <String, Map<String, dynamic>>{};
      for (final entry in decoded.entries) {
        if (entry.key is String && entry.value is Map) {
          result[entry.key as String] = Map<String, dynamic>.from(
            entry.value as Map,
          );
        }
      }
      return result;
    } catch (_) {
      return {};
    }
  }

  static Future<Map<String, dynamic>> loadAccountThemePrefsFor(
    String accountId,
  ) async => (await loadAccountThemePrefs())[accountId] ?? {};

  static Future<void>? _accountPrefsWriteQueue;

  Future<bool> persistAccountThemePrefs(
    String accountId, {
    required String themeKey,
    required String themeMode,
    required bool backgroundMotion,
    Map<String, dynamic>? pending,
    bool Function()? shouldWrite,
  }) => saveAccountThemePrefs(
    accountId,
    themeKey: themeKey,
    themeMode: themeMode,
    backgroundMotion: backgroundMotion,
    pending: pending,
    shouldWrite: shouldWrite,
  );

  static Future<void> clearAccountThemePrefs() {
    final clear = (_accountPrefsWriteQueue ?? Future<void>.value()).then((
      _,
    ) async {
      try {
        await (await SharedPreferences.getInstance()).remove(accountPrefsKey);
      } catch (_) {
        // The in-memory owner is already reset when storage is unavailable.
      }
    });
    _accountPrefsWriteQueue = clear;
    return clear;
  }

  static Future<bool> saveAccountThemePrefs(
    String accountId, {
    required String themeKey,
    required String themeMode,
    required bool backgroundMotion,
    Map<String, dynamic>? pending,
    bool Function()? shouldWrite,
  }) {
    if (accountId.trim().isEmpty) return Future.value(false);
    final result = Completer<bool>();
    final prev = _accountPrefsWriteQueue;
    late final Future<void> next;
    next = (prev ?? Future<void>.value()).then((_) async {
      try {
        if (shouldWrite != null && !shouldWrite()) {
          result.complete(false);
          return;
        }
        final prefs = await SharedPreferences.getInstance();
        if (shouldWrite != null && !shouldWrite()) {
          result.complete(false);
          return;
        }
        final all = await _readAccountThemePrefs();
        if (shouldWrite != null && !shouldWrite()) {
          result.complete(false);
          return;
        }
        all[accountId] = {
          'themeKey': themeKey,
          'theme': themeMode,
          'backgroundMotion': backgroundMotion,
          if (pending != null && pending.isNotEmpty)
            'pending': Map<String, dynamic>.from(pending),
        };
        await prefs.setString(accountPrefsKey, jsonEncode(all));
        result.complete(true);
      } catch (_) {
        // Local device preference cache is optional.
        if (!result.isCompleted) result.complete(false);
      } finally {
        if (identical(_accountPrefsWriteQueue, next)) {
          _accountPrefsWriteQueue = null;
        }
      }
    });
    _accountPrefsWriteQueue = next;
    return result.future;
  }
}
