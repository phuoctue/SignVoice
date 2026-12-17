import 'package:flutter/material.dart';

enum AppearanceField { themeKey, themeMode, backgroundMotion }

class AppearanceOwner {
  const AppearanceOwner({
    required this.epoch,
    required this.accountId,
    required this.isGuest,
    required this.persisted,
  });

  final int epoch;
  final String? accountId;
  final bool isGuest;
  final bool persisted;

  bool matches(AppearanceOwner other) =>
      epoch == other.epoch &&
      accountId == other.accountId &&
      isGuest == other.isGuest;
}

class AppearanceSnapshot {
  const AppearanceSnapshot({
    required this.themeKey,
    required this.themeMode,
    required this.backgroundMotion,
    required this.pending,
  });

  final String themeKey;
  final ThemeMode themeMode;
  final bool backgroundMotion;
  final Map<String, dynamic> pending;
}

class AppearanceLocalEdit {
  const AppearanceLocalEdit({
    required this.saveSeq,
    required this.stateVersion,
    required this.snapshot,
  });

  final int saveSeq;
  final int stateVersion;
  final AppearanceSnapshot snapshot;
}

class AppearanceRequestTicket {
  const AppearanceRequestTicket({
    required this.owner,
    required this.seq,
    required this.baseRevs,
    required this.sentRevs,
  });

  final AppearanceOwner owner;
  final int seq;
  final Map<AppearanceField, int> baseRevs;
  final Map<AppearanceField, int> sentRevs;
}

class AppearanceReconcileResult {
  const AppearanceReconcileResult({
    required this.applied,
    required this.ackedAny,
    required this.shouldPersist,
    required this.stateVersion,
    required this.snapshot,
  });

  final bool applied;
  final bool ackedAny;
  final bool shouldPersist;
  final int stateVersion;
  final AppearanceSnapshot snapshot;
}

/// Single reconciler for all appearance preference writes (bootstrap, refresh,
/// save response, retry/flush response, offline cache restore, local edits).
class AppearanceReconciler {
  AppearanceReconciler({required bool persisted})
    : _owner = AppearanceOwner(
        epoch: 0,
        accountId: null,
        isGuest: false,
        persisted: persisted,
      );

  AppearanceOwner _owner;
  bool _disposed = false;

  String _themeKey = 'default';
  ThemeMode _themeMode = ThemeMode.system;
  bool _backgroundMotion = true;

  int _revCounter = 0;
  int _requestSeq = 0;
  int _saveSeq = 0;
  int _stateVersion = 0;

  final Map<AppearanceField, int> _fieldRevs = {
    for (final field in AppearanceField.values) field: 0,
  };
  final Map<AppearanceField, int> _appliedServerSeq = {
    for (final field in AppearanceField.values) field: 0,
  };
  final Map<AppearanceField, Object> _pendingValues = {};
  final Map<AppearanceField, int> _pendingRevs = {};

  AppearanceOwner get owner => _owner;
  String get themeKey => _themeKey;
  ThemeMode get themeMode => _themeMode;
  bool get backgroundMotion => _backgroundMotion;
  bool get hasPending => _pendingValues.isNotEmpty;
  int get stateVersion => _stateVersion;

  static String wireKey(AppearanceField field) => switch (field) {
    AppearanceField.themeKey => 'themeKey',
    AppearanceField.themeMode => 'theme',
    AppearanceField.backgroundMotion => 'backgroundMotion',
  };

  static Set<AppearanceField> fieldsIn(Map<String, dynamic> body) => {
    if (body.containsKey('themeKey')) AppearanceField.themeKey,
    if (body.containsKey('theme') || body.containsKey('themeMode'))
      AppearanceField.themeMode,
    if (body.containsKey('backgroundMotion')) AppearanceField.backgroundMotion,
  };

  Map<String, dynamic> get pendingPayload => {
    for (final entry in _pendingValues.entries) wireKey(entry.key): entry.value,
  };

  AppearanceSnapshot get snapshot => AppearanceSnapshot(
    themeKey: _themeKey,
    themeMode: _themeMode,
    backgroundMotion: _backgroundMotion,
    pending: pendingPayload,
  );

  bool isCurrentOwner(AppearanceOwner candidate) =>
      !_disposed && _owner.matches(candidate);

  bool isLatestSave(int saveSeq) => saveSeq == _saveSeq;

  bool canPersist(AppearanceOwner candidate, int version) =>
      isCurrentOwner(candidate) && version == _stateVersion;

  void updateGuest(bool isGuest) {
    if (_owner.isGuest == isGuest) return;
    _owner = AppearanceOwner(
      epoch: _owner.epoch,
      accountId: _owner.accountId,
      isGuest: isGuest,
      persisted: _owner.persisted,
    );
  }

  void resetForOwner(AppearanceOwner nextOwner) {
    _owner = nextOwner;
    _themeKey = 'default';
    _themeMode = ThemeMode.system;
    _backgroundMotion = true;
    _pendingValues.clear();
    _pendingRevs.clear();
    for (final field in AppearanceField.values) {
      _fieldRevs[field] = 0;
      _appliedServerSeq[field] = 0;
    }
    _saveSeq++;
    _stateVersion++;
  }

  void dispose(int nextEpoch) {
    _disposed = true;
    _owner = AppearanceOwner(
      epoch: nextEpoch,
      accountId: null,
      isGuest: false,
      persisted: _owner.persisted,
    );
    _saveSeq++;
    _stateVersion++;
  }

  AppearanceLocalEdit recordLocalEdit({
    String? themeKey,
    ThemeMode? themeMode,
    bool? backgroundMotion,
    required bool markPending,
    bool advanceSaveSeq = true,
  }) {
    final trimmedKey = themeKey?.trim();
    if (trimmedKey != null && trimmedKey.isNotEmpty) {
      _themeKey = trimmedKey;
      final rev = ++_revCounter;
      _fieldRevs[AppearanceField.themeKey] = rev;
      if (markPending) {
        _pendingValues[AppearanceField.themeKey] = trimmedKey;
        _pendingRevs[AppearanceField.themeKey] = rev;
      }
    }
    if (themeMode != null) {
      _themeMode = themeMode;
      final rev = ++_revCounter;
      _fieldRevs[AppearanceField.themeMode] = rev;
      if (markPending) {
        _pendingValues[AppearanceField.themeMode] = themeMode.name
            .toUpperCase();
        _pendingRevs[AppearanceField.themeMode] = rev;
      }
    }
    if (backgroundMotion != null) {
      _backgroundMotion = backgroundMotion;
      final rev = ++_revCounter;
      _fieldRevs[AppearanceField.backgroundMotion] = rev;
      if (markPending) {
        _pendingValues[AppearanceField.backgroundMotion] = backgroundMotion;
        _pendingRevs[AppearanceField.backgroundMotion] = rev;
      }
    }
    if (advanceSaveSeq) _saveSeq++;
    _stateVersion++;
    return AppearanceLocalEdit(
      saveSeq: _saveSeq,
      stateVersion: _stateVersion,
      snapshot: snapshot,
    );
  }

  /// Reserves per-field revisions for explicit appearance writes made via
  /// `saveSettings(...)` before they enter the settings queue.
  Map<AppearanceField, int> claimFieldsForSave(Set<AppearanceField> fields) {
    final claimed = <AppearanceField, int>{};
    for (final field in fields) {
      final rev = ++_revCounter;
      _fieldRevs[field] = rev;
      claimed[field] = rev;
    }
    return claimed;
  }

  /// Records the revision snapshot current when an outbound request is sent.
  AppearanceRequestTicket beginRequest({
    Map<AppearanceField, int> sentRevs = const {},
  }) {
    final baseRevs = <AppearanceField, int>{
      for (final field in AppearanceField.values)
        field: sentRevs[field] ?? (_fieldRevs[field] ?? 0),
    };
    return AppearanceRequestTicket(
      owner: _owner,
      seq: ++_requestSeq,
      baseRevs: baseRevs,
      sentRevs: Map<AppearanceField, int>.unmodifiable(sentRevs),
    );
  }

  /// Records a flush request for the currently pending appearance fields.
  ({Map<String, dynamic> payload, AppearanceRequestTicket ticket})
  beginPendingFlush() {
    final payload = pendingPayload;
    final sentRevs = <AppearanceField, int>{
      for (final field in _pendingValues.keys) field: _fieldRevs[field] ?? 0,
    };
    return (payload: payload, ticket: beginRequest(sentRevs: sentRevs));
  }

  /// Resets all appearance preferences to defaults (e.g. `clearPersistedData`)
  /// and returns a ticket that commits the cleared state.
  AppearanceRequestTicket resetSettings() {
    _pendingValues.clear();
    _pendingRevs.clear();
    final sentRevs = <AppearanceField, int>{};
    for (final field in AppearanceField.values) {
      final rev = ++_revCounter;
      _fieldRevs[field] = rev;
      sentRevs[field] = rev;
    }
    _saveSeq++;
    _stateVersion++;
    return beginRequest(sentRevs: sentRevs);
  }

  /// Restores cached appearance preferences for [owner] without overwriting
  /// any field that has already been edited locally or synced from the server.
  bool applyCacheRestore(
    AppearanceOwner owner,
    Map<String, dynamic> prefs, {
    bool restorePending = false,
  }) {
    if (!isCurrentOwner(owner) || prefs.isEmpty) return false;
    final pendingMap = restorePending && prefs['pending'] is Map
        ? prefs['pending'] as Map
        : null;
    var changed = false;

    for (final field in AppearanceField.values) {
      if ((_fieldRevs[field] ?? 0) != 0 ||
          (_appliedServerSeq[field] ?? 0) != 0 ||
          _pendingValues.containsKey(field)) {
        continue;
      }

      if (pendingMap != null && _applyCachedField(field, pendingMap, true)) {
        changed = true;
        continue;
      }
      if (_applyCachedField(field, prefs, false)) {
        changed = true;
      }
    }

    if (changed) _stateVersion++;
    return changed;
  }

  bool _applyCachedField(
    AppearanceField field,
    Map<dynamic, dynamic> source,
    bool asPending,
  ) {
    switch (field) {
      case AppearanceField.themeKey:
        final raw = source['themeKey'];
        if (raw is! String || raw.trim().isEmpty) return false;
        final trimmed = raw.trim();
        _themeKey = trimmed;
        if (asPending) {
          final rev = ++_revCounter;
          _fieldRevs[field] = rev;
          _pendingValues[field] = trimmed;
          _pendingRevs[field] = rev;
        }
        return true;
      case AppearanceField.themeMode:
        final raw = source['themeMode'] ?? source['theme'];
        if (raw is! String) return false;
        final normalized = raw.toUpperCase();
        if (asPending &&
            !const ['LIGHT', 'DARK', 'SYSTEM'].contains(normalized)) {
          return false;
        }
        _themeMode = _parseThemeMode(normalized);
        if (asPending) {
          final rev = ++_revCounter;
          _fieldRevs[field] = rev;
          _pendingValues[field] = normalized;
          _pendingRevs[field] = rev;
        }
        return true;
      case AppearanceField.backgroundMotion:
        final raw = source['backgroundMotion'];
        if (raw is! bool) return false;
        _backgroundMotion = raw;
        if (asPending) {
          final rev = ++_revCounter;
          _fieldRevs[field] = rev;
          _pendingValues[field] = raw;
          _pendingRevs[field] = rev;
        }
        return true;
    }
  }

  /// Applies a settings response (bootstrap, refresh, save, or retry flush)
  /// field-by-field under one rule: owner must match, no local edit or write
  /// commit of a field happened after the request was sent, pending edits are
  /// never overwritten, and older reads cannot revert newer server responses.
  AppearanceReconcileResult applyServerResponse(
    AppearanceRequestTicket ticket,
    Map<String, dynamic> settings, {
    Map<AppearanceField, int>? ackRevs,
  }) {
    if (!isCurrentOwner(ticket.owner)) {
      return AppearanceReconcileResult(
        applied: false,
        ackedAny: false,
        shouldPersist: false,
        stateVersion: _stateVersion,
        snapshot: snapshot,
      );
    }

    final effectiveSentRevs = ackRevs ?? ticket.sentRevs;
    var anyFieldApplied = false;
    var ackedAny = false;

    for (final field in AppearanceField.values) {
      final sentRev = effectiveSentRevs[field];
      final expectedRev = sentRev ?? (ticket.baseRevs[field] ?? 0);
      final currentRev = _fieldRevs[field] ?? 0;

      if (expectedRev != currentRev) continue;

      if (sentRev != null) {
        final pendingRev = _pendingRevs[field];
        if (pendingRev != null && pendingRev <= sentRev) {
          _pendingValues.remove(field);
          _pendingRevs.remove(field);
          ackedAny = true;
        }
      }

      if (_pendingValues.containsKey(field)) continue;

      if (sentRev == null && ticket.seq < (_appliedServerSeq[field] ?? 0)) {
        continue;
      }

      _applyServerField(field, settings);
      if (sentRev != null) {
        // Commit advances the field revision so any concurrent read started
        // before this write landed (e.g. a stale bootstrap GET) cannot revert it.
        _fieldRevs[field] = ++_revCounter;
      }
      if (ticket.seq > (_appliedServerSeq[field] ?? 0)) {
        _appliedServerSeq[field] = ticket.seq;
      }
      anyFieldApplied = true;
    }

    final shouldPersist = anyFieldApplied || ackedAny;
    if (shouldPersist) {
      _stateVersion++;
    }

    return AppearanceReconcileResult(
      applied: anyFieldApplied,
      ackedAny: ackedAny,
      shouldPersist: shouldPersist,
      stateVersion: _stateVersion,
      snapshot: snapshot,
    );
  }

  void _applyServerField(AppearanceField field, Map<String, dynamic> settings) {
    switch (field) {
      case AppearanceField.themeKey:
        final raw = settings['themeKey'];
        _themeKey = raw is String && raw.trim().isNotEmpty
            ? raw.trim()
            : 'default';
      case AppearanceField.themeMode:
        final raw = settings['themeMode'] ?? settings['theme'];
        _themeMode = _parseThemeMode(raw is String ? raw.toUpperCase() : null);
      case AppearanceField.backgroundMotion:
        _backgroundMotion = settings['backgroundMotion'] != false;
    }
  }

  static ThemeMode _parseThemeMode(String? normalized) => switch (normalized) {
    'LIGHT' => ThemeMode.light,
    'DARK' => ThemeMode.dark,
    _ => ThemeMode.system,
  };
}
