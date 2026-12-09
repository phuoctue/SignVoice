import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../api/api_config.dart';
import 'token_store.dart';

/// Tokens use platform secure storage.
class SecureTokenStorage implements TokenStore {
  SecureTokenStorage({FlutterSecureStorage? secureStorage})
    : _secureStorage =
          secureStorage ??
          const FlutterSecureStorage(
            aOptions: AndroidOptions(encryptedSharedPreferences: true),
          );
  static final instance = SecureTokenStorage();
  static int offlineSessionGeneration = 0;
  final FlutterSecureStorage _secureStorage;
  SharedPreferences? _prefs;
  String? _nativeAccessToken;
  bool _accessLoaded = false;
  int _generation = 0;
  Future<String?>? _accessRead;
  Future<void>? _initializing;

  Future<void> init() => _initializing ??= _init().catchError((Object error) {
    _initializing = null;
    throw error;
  });

  Future<void> _init() async {
    _prefs = await SharedPreferences.getInstance();
    // Remove tokens written by the old, unencrypted implementation.
    await _prefs!.remove(ApiConfig.accessTokenKey);
    await _prefs!.remove(ApiConfig.refreshTokenKey);
  }

  Future<bool> saveAccessToken(String token) =>
      _saveAccessToken(token, invalidateOfflineSession: true);

  Future<bool> _saveAccessToken(
    String token, {
    required bool invalidateOfflineSession,
  }) async {
    if (invalidateOfflineSession) offlineSessionGeneration++;
    await _secureStorage.write(key: ApiConfig.accessTokenKey, value: token);
    _generation++;
    _nativeAccessToken = token;
    _accessLoaded = true;
    _accessRead = null;
    return true;
  }

  @override
  Future<String?> getAccessToken() async {
    await init();
    while (!_accessLoaded) {
      final generation = _generation;
      final read = _accessRead ??= _secureStorage.read(
        key: ApiConfig.accessTokenKey,
      );
      try {
        final value = await read;
        if (generation != _generation) continue;
        _nativeAccessToken = value;
        _accessLoaded = true;
      } catch (_) {
        if (generation != _generation) continue;
        rethrow;
      } finally {
        if (identical(_accessRead, read)) _accessRead = null;
      }
    }
    return _nativeAccessToken;
  }

  Future<bool> saveRefreshToken(String token) =>
      _saveRefreshToken(token, invalidateOfflineSession: true);

  Future<bool> _saveRefreshToken(
    String token, {
    required bool invalidateOfflineSession,
  }) async {
    if (invalidateOfflineSession) offlineSessionGeneration++;
    await _secureStorage.write(key: ApiConfig.refreshTokenKey, value: token);
    return true;
  }

  @override
  Future<String?> getRefreshToken() async {
    await init();
    return _secureStorage.read(key: ApiConfig.refreshTokenKey);
  }

  @override
  Future<void> saveTokens({
    required String accessToken,
    required String refreshToken,
    // Same-owner rotation keeps the verified session until both writes finish.
    bool rotatingSession = false,
  }) async {
    await init();
    await _saveRefreshToken(
      refreshToken,
      invalidateOfflineSession: !rotatingSession,
    );
    await _saveAccessToken(
      accessToken,
      invalidateOfflineSession: !rotatingSession,
    );
  }

  @override
  Future<void> saveUserInfo({
    required String userId,
    required String role,
  }) async {
    await init();
    offlineSessionGeneration++;
    await _prefs!.setString(ApiConfig.userIdKey, userId);
    await _prefs!.setString(ApiConfig.userRoleKey, role);
  }

  @override
  Future<String?> getUserRole() async {
    await init();
    return _prefs!.getString(ApiConfig.userRoleKey);
  }

  Future<String?> getUserId() async {
    await init();
    return _prefs!.getString(ApiConfig.userIdKey);
  }

  @override
  Future<bool> isAuthenticated() async =>
      (await getAccessToken())?.isNotEmpty == true;

  Future<void> clearTokens() async {
    offlineSessionGeneration++;
    _generation++;
    _nativeAccessToken = null;
    _accessLoaded = true;
    _accessRead = null;
    await Future.wait([
      _secureStorage.delete(key: ApiConfig.accessTokenKey),
      _secureStorage.delete(key: ApiConfig.refreshTokenKey),
    ]);
  }

  @override
  Future<void> clearAll() async {
    await clearTokens();
    await init();
    final owner = _prefs!.getString(ApiConfig.userIdKey);
    if (owner != null) {
      final prefix = 'signvoice.study.v1:$owner:';
      for (final key in _prefs!.getKeys().where(
        (key) => key.startsWith(prefix) && key.endsWith(':cursorPending'),
      )) {
        await _prefs!.remove(key);
      }
    }
    await _prefs!.remove(ApiConfig.userIdKey);
    await _prefs!.remove(ApiConfig.userRoleKey);
  }
}
