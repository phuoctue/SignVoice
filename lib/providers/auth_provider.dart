import 'package:flutter/foundation.dart';

import 'dart:async';

import '../models/user_model.dart';
import '../services/auth/auth_service.dart';
import '../services/api/api_exception.dart';

enum AuthState { initial, loading, authenticated, unauthenticated, error }

class AuthProvider extends ChangeNotifier {
  AuthProvider({AuthService? authService})
    : _authService = authService ?? AuthService.instance {
    _authService.sessionInvalidated.addListener(_sessionExpired);
  }
  final AuthService _authService;
  int _epoch = 0;
  bool _disposed = false;
  AuthState _state = AuthState.initial;
  UserModel? _user;
  Future<void>? _userRefresh;
  int? _userRefreshEpoch;
  int _profileRevision = 0;
  String? _errorMessage;
  Object? _failure;
  bool _restoringSession = false;
  Completer<void>? _logout;
  bool get isRestoringSession => _restoringSession;

  int get accountEpoch => _epoch;
  AuthState get state => _state;
  UserModel? get user => _user;
  String? get errorMessage => _errorMessage;
  Object? get failure => _failure;
  bool get isAuthenticated =>
      _state == AuthState.authenticated && _user != null;
  bool get isLoading => _state == AuthState.loading;
  bool get isAdmin => isAuthenticated && _user!.isAdmin;
  bool get isStaff => isAuthenticated && _user!.isStaff;
  bool can(String permission) =>
      isAuthenticated && _user!.hasPermission(permission);
  bool _current(int epoch) => !_disposed && epoch == _epoch;
  void _notify() {
    if (!_disposed) notifyListeners();
  }

  void _sessionExpired() {
    if (_logout != null) return;
    // Restore handles its own result, including cleanup when no session exists.
    if (_restoringSession && _user == null) return;
    _restoringSession = false;
    _epoch++;
    _user = null;
    _state = AuthState.unauthenticated;
    _errorMessage = 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
    _failure = TokenExpiredException();
    _notify();
  }

  String _message(Object error) {
    _failure = error;
    return error is ApiException
        ? error.message
        : 'Không thể xác thực. Vui lòng thử lại.';
  }

  Future<bool> _authenticate(Future<UserModel> Function() request) async {
    _restoringSession = false;
    final epoch = ++_epoch, previous = _user;
    _state = AuthState.loading;
    _errorMessage = null;
    _notify();
    try {
      final result = await request();
      if (!_current(epoch)) return false;
      _user = result;
      _state = AuthState.authenticated;
      _notify();
      return true;
    } catch (error) {
      if (!_current(epoch)) return false;
      _user = previous;
      _state = previous == null ? AuthState.error : AuthState.authenticated;
      _errorMessage = _message(error);
      _notify();
      return false;
    }
  }

  Future<void> initialize() async {
    _restoringSession = true;
    final epoch = ++_epoch;
    _state = AuthState.loading;
    _notify();
    try {
      final result = await _authService.restoreSession();
      if (!_current(epoch)) return;
      if (result?.isGuest == true) {
        await _authService.clearLocalSession();
        if (!_current(epoch)) return;
      }
      _user = result?.isGuest == true ? null : result;
      _restoringSession = false;
      _state = _user == null
          ? AuthState.unauthenticated
          : AuthState.authenticated;
      _notify();
    } catch (error) {
      if (!_current(epoch)) return;
      _restoringSession = false;
      _user = null;
      _state = AuthState.unauthenticated;
      if (error is UnauthorizedException) {
        _sessionExpired();
        return;
      }
      _errorMessage = _message(error);
      _notify();
    }
  }

  Future<bool> register({
    required String email,
    required String password,
    required String displayName,
  }) => _registerAndRequireLogin(
    () => _authService.register(
      email: email,
      password: password,
      displayName: displayName,
    ),
  );
  Future<bool> login({required String email, required String password}) =>
      _authenticate(() => _authService.login(email: email, password: password));
  Future<Map<String, bool>> oauthProviders() => _authService.oauthProviders();
  Future<bool> _registerAndRequireLogin(
    Future<UserModel> Function() request,
  ) async {
    final previous = _user;
    final epoch = ++_epoch;
    _state = AuthState.loading;
    _errorMessage = null;
    _notify();
    try {
      await request();
      if (!_current(epoch)) return false;
      _user = null;
      _state = AuthState.unauthenticated;
      _notify();
      return true;
    } catch (error) {
      if (!_current(epoch)) return false;
      _user = previous;
      _state = previous == null ? AuthState.error : AuthState.authenticated;
      _errorMessage = _message(error);
      _notify();
      return false;
    }
  }

  Future<bool> completeOAuth() => _authenticate(_authService.completeOAuth);
  Future<bool> loginWithGoogle() => _authenticate(_authService.signInGoogle);
  Future<bool> linkGoogle() async {
    final epoch = _epoch, id = _user?.id;
    _errorMessage = null;
    try {
      final user = await _authService.linkGoogle();
      if (!_current(epoch) || _user?.id != id || user.id != id) return false;
      _profileRevision++;
      _user = user;
      _notify();
      return true;
    } catch (error) {
      if (_current(epoch)) {
        _errorMessage = _message(error);
        _notify();
      }
      return false;
    }
  }

  Future<bool> changePassword({
    required String currentPassword,
    required String newPassword,
  }) async {
    final epoch = _epoch;
    try {
      if (_user?.accountType == AccountType.google) {
        await _authService.setPassword(newPassword: newPassword);
      } else {
        await _authService.changePassword(
          currentPassword: currentPassword,
          newPassword: newPassword,
        );
      }
      if (_current(epoch)) {
        _user = null;
        _state = AuthState.unauthenticated;
        _errorMessage = null;
        _epoch++;
        _notify();
      }
      return _state == AuthState.unauthenticated;
    } catch (error) {
      if (_current(epoch)) {
        _errorMessage = _message(error);
        _notify();
      }
      return false;
    }
  }

  Future<void> logout() {
    final pending = _logout;
    if (pending != null) return pending.future;
    final operation = Completer<void>();
    _logout = operation;
    operation.complete(
      _completeLogout().whenComplete(() {
        _logout = null;
      }),
    );
    return operation.future;
  }

  Future<void> _completeLogout() async {
    _restoringSession = false;
    final epoch = ++_epoch;
    try {
      await _authService.logout();
    } catch (_) {
      /* The local session is still cleared by the service. */
    } finally {
      if (_current(epoch)) {
        _user = null;
        _state = AuthState.unauthenticated;
        _errorMessage = null;
        _notify();
      }
    }
  }

  Future<void> refreshUser() {
    if (!isAuthenticated) return Future.value();
    if (_userRefresh != null && _userRefreshEpoch == _epoch) {
      return _userRefresh!;
    }
    final epoch = _epoch;
    late final Future<void> request;
    request = _refreshUser(epoch, _user!.id).whenComplete(() {
      if (identical(_userRefresh, request)) {
        _userRefresh = null;
        _userRefreshEpoch = null;
      }
    });
    _userRefreshEpoch = epoch;
    return _userRefresh = request;
  }

  Future<void> _refreshUser(int epoch, String id) async {
    final profileRevision = _profileRevision;
    try {
      final result = await _authService.getCurrentUser();
      if (_current(epoch) && _user?.id == id) {
        _user = profileRevision == _profileRevision
            ? result
            : result.copyWith(
                displayName: _user!.displayName,
                email: _user!.email,
                avatarUrl: _user!.avatarUrl,
              );
        _notify();
      }
    } on UnauthorizedException {
      if (_current(epoch)) _sessionExpired();
    } catch (error) {
      if (_current(epoch)) {
        _errorMessage = _message(error);
        _notify();
      }
    }
  }

  /// Update display fields only after the profile endpoint acknowledged them.
  /// Authorization, roles, status and account identity remain server controlled.
  void applyAcknowledgedProfile({
    required String userId,
    required String displayName,
    required String email,
    required String avatarUrl,
  }) {
    if (!isAuthenticated || _user?.id != userId) return;
    _profileRevision++;
    _user = _user!.copyWith(
      displayName: displayName,
      email: email,
      avatarUrl: avatarUrl,
    );
    _notify();
  }

  void clearError() {
    _errorMessage = null;
    if (_state == AuthState.error) {
      _state = _user == null
          ? AuthState.unauthenticated
          : AuthState.authenticated;
    }
    _notify();
  }

  @override
  void dispose() {
    _disposed = true;
    _epoch++;
    _authService.sessionInvalidated.removeListener(_sessionExpired);
    super.dispose();
  }
}
