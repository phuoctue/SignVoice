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

class AppearanceQueuedIntent {
  const AppearanceQueuedIntent({
    required this.id,
    required this.owner,
    required this.fieldRevs,
    this.saveSeq,
  });

  final int id;
  final AppearanceOwner owner;
  final Map<AppearanceField, int> fieldRevs;
  final int? saveSeq;
}

class AppearanceRequestTicket {
  const AppearanceRequestTicket({
    required this.owner,
    required this.seq,
    required this.baseRevs,
    required this.baseWriteVersions,
    required this.sentRevs,
    this.intentId,
  });

  final AppearanceOwner owner;
  final int seq;
  final Map<AppearanceField, int> baseRevs;
  final Map<AppearanceField, int> baseWriteVersions;
  final Map<AppearanceField, int> sentRevs;
  final int? intentId;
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

  // Reserve revision 1 for pending edits restored from a previous session's
  // disk cache so current-session edits/intents always sort strictly newer.
  static const int _restoredPendingRev = 1;

  int _revCounter = _restoredPendingRev;
  int _requestSeq = 0;
  int _intentIdCounter = 0;
  int _saveSeq = 0;
  int _stateVersion = 0;

  final Map<AppearanceField, int> _fieldRevs = {
    for (final field in AppearanceField.values) field: 0,
  };
  final Map<AppearanceField, int> _writeVersions = {
    for (final field in AppearanceField.values) field: 0,
  };
  final Map<AppearanceField, int> _appliedServerSeq = {
    for (final field in AppearanceField.values) field: 0,
  };
  final Map<AppearanceField, Object> _pendingValues = {};
  final Map<AppearanceField, int> _pendingRevs = {};
  final Map<int, AppearanceQueuedIntent> _queuedIntents = {};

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
    _queuedIntents.clear();
    for (final field in AppearanceField.values) {
      _fieldRevs[field] = 0;
      _writeVersions[field] = 0;
      _appliedServerSeq[field] = 0;
    }
    _revCounter = _restoredPendingRev;
    _saveSeq++;
    _stateVersion++;
  }

  void dispose(int nextEpoch) {
    _disposed = true;
    _queuedIntents.clear();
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
    final updatedRevs = <AppearanceField, int>{};
    final trimmedKey = themeKey?.trim();
    if (trimmedKey != null && trimmedKey.isNotEmpty) {
      _themeKey = trimmedKey;
      final rev = ++_revCounter;
      _fieldRevs[AppearanceField.themeKey] = rev;
      _writeVersions[AppearanceField.themeKey] =
          (_writeVersions[AppearanceField.themeKey] ?? 0) + 1;
      updatedRevs[AppearanceField.themeKey] = rev;
      if (markPending) {
        _pendingValues[AppearanceField.themeKey] = trimmedKey;
        _pendingRevs[AppearanceField.themeKey] = rev;
      }
    }
    if (themeMode != null) {
      _themeMode = themeMode;
      final rev = ++_revCounter;
      _fieldRevs[AppearanceField.themeMode] = rev;
      _writeVersions[AppearanceField.themeMode] =
          (_writeVersions[AppearanceField.themeMode] ?? 0) + 1;
      updatedRevs[AppearanceField.themeMode] = rev;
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
      _writeVersions[AppearanceField.backgroundMotion] =
          (_writeVersions[AppearanceField.backgroundMotion] ?? 0) + 1;
      updatedRevs[AppearanceField.backgroundMotion] = rev;
      if (markPending) {
        _pendingValues[AppearanceField.backgroundMotion] = backgroundMotion;
        _pendingRevs[AppearanceField.backgroundMotion] = rev;
      }
    }
    if (updatedRevs.isNotEmpty) {
      _pruneSupersededIntents(updatedRevs);
    }
    if (advanceSaveSeq) _saveSeq++;
    _stateVersion++;
    return AppearanceLocalEdit(
      saveSeq: _saveSeq,
      stateVersion: _stateVersion,
      snapshot: snapshot,
    );
  }

  /// Registers a queued flush intent holding each pending field's own revision.
  AppearanceQueuedIntent? enqueuePendingFlush({int? saveSeq}) {
    if (_pendingValues.isEmpty) return null;
    final fieldRevs = <AppearanceField, int>{
      for (final field in _pendingValues.keys)
        if (_pendingRevs.containsKey(field)) field: _pendingRevs[field]!,
    };
    if (fieldRevs.isEmpty) return null;
    final intent = AppearanceQueuedIntent(
      id: ++_intentIdCounter,
      owner: _owner,
      fieldRevs: Map<AppearanceField, int>.unmodifiable(fieldRevs),
      saveSeq: saveSeq,
    );
    _queuedIntents[intent.id] = intent;
    return intent;
  }

  /// Registers a queued explicit save intent (`saveSettings`) with fresh
  /// per-field revisions without altering committed/pending revisions yet.
  AppearanceQueuedIntent enqueueExplicitSave(Set<AppearanceField> fields) {
    final fieldRevs = <AppearanceField, int>{
      for (final field in fields) field: ++_revCounter,
    };
    final intent = AppearanceQueuedIntent(
      id: ++_intentIdCounter,
      owner: _owner,
      fieldRevs: Map<AppearanceField, int>.unmodifiable(fieldRevs),
    );
    _queuedIntents[intent.id] = intent;
    return intent;
  }

  void finishIntent(AppearanceQueuedIntent? intent) {
    if (intent == null) return;
    _queuedIntents.remove(intent.id);
  }

  /// Records the revision snapshot current when an outbound request is sent.
  AppearanceRequestTicket beginRequest({
    Map<AppearanceField, int> sentRevs = const {},
    int? intentId,
  }) {
    final baseRevs = <AppearanceField, int>{
      for (final field in AppearanceField.values) field: _fieldRevs[field] ?? 0,
    };
    final baseWriteVersions = <AppearanceField, int>{
      for (final field in AppearanceField.values)
        field: _writeVersions[field] ?? 0,
    };
    return AppearanceRequestTicket(
      owner: _owner,
      seq: ++_requestSeq,
      baseRevs: baseRevs,
      baseWriteVersions: baseWriteVersions,
      sentRevs: Map<AppearanceField, int>.unmodifiable(sentRevs),
      intentId: intentId,
    );
  }

  /// Builds a flush payload for [intent], dropping any field already synced or
  /// superseded by a newer local edit or newer queued intent.
  ({Map<String, dynamic> payload, AppearanceRequestTicket ticket})?
  preparePendingFlush(AppearanceQueuedIntent intent) {
    if (!isCurrentOwner(intent.owner)) return null;
    final activeIntent = _queuedIntents[intent.id];
    if (activeIntent == null) return null;
    final payload = <String, dynamic>{};
    final sentRevs = <AppearanceField, int>{};
    for (final entry in activeIntent.fieldRevs.entries) {
      final field = entry.key;
      final intentRev = entry.value;
      if (!_pendingValues.containsKey(field)) continue;
      final pendingRev = _pendingRevs[field];
      if (pendingRev == null || pendingRev != intentRev) continue;
      if (_isFieldSuperseded(field, intentRev, excludeIntentId: intent.id)) {
        continue;
      }
      payload[wireKey(field)] = _pendingValues[field];
      sentRevs[field] = intentRev;
    }
    if (payload.isEmpty) return null;
    return (
      payload: payload,
      ticket: beginRequest(sentRevs: sentRevs, intentId: intent.id),
    );
  }

  /// Builds an outbound `saveSettings` payload, stripping any appearance field
  /// superseded by a newer local edit or newer queued intent before sending.
  ({Map<String, dynamic> payload, AppearanceRequestTicket ticket})?
  prepareExplicitSave(
    AppearanceOwner owner,
    Map<String, dynamic> body, {
    AppearanceQueuedIntent? intent,
  }) {
    if (!isCurrentOwner(owner)) return null;
    if (intent == null) {
      return (payload: Map<String, dynamic>.of(body), ticket: beginRequest());
    }
    final activeIntent = _queuedIntents[intent.id];
    final payload = Map<String, dynamic>.of(body);
    final sentRevs = <AppearanceField, int>{};
    for (final entry in intent.fieldRevs.entries) {
      final field = entry.key;
      final intentRev = entry.value;
      final stillActive = activeIntent?.fieldRevs[field] == intentRev;
      if (!stillActive ||
          _isFieldSuperseded(field, intentRev, excludeIntentId: intent.id)) {
        _removeFieldKeys(payload, field);
        continue;
      }
      sentRevs[field] = intentRev;
    }
    if (payload.isEmpty) return null;
    return (
      payload: payload,
      ticket: beginRequest(sentRevs: sentRevs, intentId: intent.id),
    );
  }

  bool _isFieldSuperseded(
    AppearanceField field,
    int intentRev, {
    int? excludeIntentId,
  }) {
    if ((_fieldRevs[field] ?? 0) > intentRev) return true;
    if ((_pendingRevs[field] ?? 0) > intentRev) return true;
    for (final other in _queuedIntents.values) {
      if (other.id == excludeIntentId) continue;
      final otherRev = other.fieldRevs[field];
      if (otherRev != null && otherRev > intentRev) return true;
    }
    return false;
  }

  void _pruneSupersededIntents(
    Map<AppearanceField, int> newerRevs, {
    int? excludeIntentId,
  }) {
    if (_queuedIntents.isEmpty || newerRevs.isEmpty) return;
    final toRemove = <int>[];
    final toUpdate = <int, AppearanceQueuedIntent>{};
    for (final entry in _queuedIntents.entries) {
      if (entry.key == excludeIntentId) continue;
      final intent = entry.value;
      var changed = false;
      final remaining = <AppearanceField, int>{};
      for (final fieldEntry in intent.fieldRevs.entries) {
        final newer = newerRevs[fieldEntry.key];
        if (newer != null && fieldEntry.value < newer) {
          changed = true;
        } else {
          remaining[fieldEntry.key] = fieldEntry.value;
        }
      }
      if (!changed) continue;
      if (remaining.isEmpty) {
        toRemove.add(entry.key);
      } else {
        toUpdate[entry.key] = AppearanceQueuedIntent(
          id: intent.id,
          owner: intent.owner,
          fieldRevs: Map<AppearanceField, int>.unmodifiable(remaining),
          saveSeq: intent.saveSeq,
        );
      }
    }
    for (final id in toRemove) {
      _queuedIntents.remove(id);
    }
    _queuedIntents.addAll(toUpdate);
  }

  static void _removeFieldKeys(
    Map<String, dynamic> payload,
    AppearanceField field,
  ) {
    switch (field) {
      case AppearanceField.themeKey:
        payload.remove('themeKey');
      case AppearanceField.themeMode:
        payload.remove('theme');
        payload.remove('themeMode');
      case AppearanceField.backgroundMotion:
        payload.remove('backgroundMotion');
    }
  }

  /// Resets all appearance preferences to defaults (e.g. `clearPersistedData`)
  /// and returns a ticket that commits the cleared state.
  AppearanceRequestTicket resetSettings() {
    _pendingValues.clear();
    _pendingRevs.clear();
    _queuedIntents.clear();
    final sentRevs = <AppearanceField, int>{};
    for (final field in AppearanceField.values) {
      final rev = ++_revCounter;
      _fieldRevs[field] = rev;
      _writeVersions[field] = (_writeVersions[field] ?? 0) + 1;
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
          (_writeVersions[field] ?? 0) != 0 ||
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
          _fieldRevs[field] = _restoredPendingRev;
          _writeVersions[field] = (_writeVersions[field] ?? 0) + 1;
          _pendingValues[field] = trimmed;
          _pendingRevs[field] = _restoredPendingRev;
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
          _fieldRevs[field] = _restoredPendingRev;
          _writeVersions[field] = (_writeVersions[field] ?? 0) + 1;
          _pendingValues[field] = normalized;
          _pendingRevs[field] = _restoredPendingRev;
        }
        return true;
      case AppearanceField.backgroundMotion:
        final raw = source['backgroundMotion'];
        if (raw is! bool) return false;
        _backgroundMotion = raw;
        if (asPending) {
          _fieldRevs[field] = _restoredPendingRev;
          _writeVersions[field] = (_writeVersions[field] ?? 0) + 1;
          _pendingValues[field] = raw;
          _pendingRevs[field] = _restoredPendingRev;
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
    final committedRevs = <AppearanceField, int>{};
    var anyFieldApplied = false;
    var ackedAny = false;

    for (final field in AppearanceField.values) {
      final sentRev = effectiveSentRevs[field];
      final currentRev = _fieldRevs[field] ?? 0;

      if (sentRev != null) {
        if (currentRev > sentRev) continue;
        final pendingRev = _pendingRevs[field];
        if (pendingRev != null && pendingRev > sentRev) continue;

        if (pendingRev != null && pendingRev <= sentRev) {
          _pendingValues.remove(field);
          _pendingRevs.remove(field);
          ackedAny = true;
        }

        _applyServerField(field, settings);
        if (sentRev > currentRev) {
          _fieldRevs[field] = sentRev;
        }
        // Commit advances the write version so concurrent reads started before
        // this write landed cannot revert it, without blocking newer writes.
        _writeVersions[field] = (_writeVersions[field] ?? 0) + 1;
        committedRevs[field] = sentRev;
        if (ticket.seq > (_appliedServerSeq[field] ?? 0)) {
          _appliedServerSeq[field] = ticket.seq;
        }
        anyFieldApplied = true;
      } else {
        if (_pendingValues.containsKey(field)) continue;
        if ((ticket.baseRevs[field] ?? 0) != currentRev) continue;
        if ((ticket.baseWriteVersions[field] ?? 0) !=
            (_writeVersions[field] ?? 0)) {
          continue;
        }
        if (ticket.seq < (_appliedServerSeq[field] ?? 0)) continue;

        _applyServerField(field, settings);
        if (ticket.seq > (_appliedServerSeq[field] ?? 0)) {
          _appliedServerSeq[field] = ticket.seq;
        }
        anyFieldApplied = true;
      }
    }

    if (committedRevs.isNotEmpty) {
      _pruneSupersededIntents(committedRevs, excludeIntentId: ticket.intentId);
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
