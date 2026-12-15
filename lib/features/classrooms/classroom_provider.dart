import 'package:flutter/foundation.dart';

import '../../services/api/api_exception.dart';

import 'classroom_service.dart';

class ClassroomProvider extends ChangeNotifier {
  ClassroomProvider(this.service);
  final ClassroomService service;
  MyClassesPage? page;
  ClassPreview? target;
  Object? loadError, actionError;
  bool loading = false, busy = false;
  int _generation = 0, _previewSequence = 0;
  bool _disposed = false;
  final _cursors = <String>[];
  List<String>? _retryCursors;
  bool get hasPrevious => _cursors.isNotEmpty;
  void _notify() {
    if (!_disposed) notifyListeners();
  }

  bool _current(int generation) => !_disposed && generation == _generation;

  void clear() {
    _generation++;
    _previewSequence++;
    page = null;
    target = null;
    loadError = null;
    actionError = null;
    busy = false;
    loading = false;
    _cursors.clear();
    _retryCursors = null;
    // The account boundary rebuilds the screen immediately.
  }

  Future<void> load({
    bool first = false,
    bool next = false,
    bool previous = false,
  }) async {
    if (busy || loading) return;
    final cursors = first
        ? <String>[]
        : next
        ? [..._cursors, ?page?.nextCursor]
        : previous
        ? _cursors.take(_cursors.isEmpty ? 0 : _cursors.length - 1).toList()
        : List<String>.of(_retryCursors ?? _cursors);
    final cursor = cursors.isEmpty ? null : cursors.last;
    _retryCursors = cursors;
    final generation = _generation;
    loading = true;
    loadError = null;
    _notify();
    try {
      final result = await service.list(cursor: cursor);
      if (!_current(generation)) return;
      _cursors
        ..clear()
        ..addAll(cursors);
      _retryCursors = null;
      page = result;
    } catch (error) {
      if (_current(generation)) loadError = error;
    } finally {
      if (_current(generation)) {
        loading = false;
        _notify();
      }
    }
  }

  void cancelPreview() {
    _previewSequence++;
    target = null;
    actionError = null;
    _notify();
  }

  void review(ClassPreview value) {
    if (busy) return;
    _previewSequence++;
    target = value;
    actionError = null;
    _notify();
  }

  Future<void> preview(String code) async {
    if (busy) return;
    final sequence = ++_previewSequence, generation = _generation;
    target = null;
    actionError = null;
    busy = true;
    _notify();
    try {
      final result = await service.preview(code);
      if (_current(generation) && sequence == _previewSequence) target = result;
    } catch (error) {
      if (_current(generation) && sequence == _previewSequence) {
        actionError = error;
      }
    } finally {
      if (_current(generation)) {
        busy = false;
        _notify();
      }
    }
  }

  Future<bool> _mutate(Future<void> Function() operation) async {
    if (busy || loading) return false;
    final generation = _generation;
    busy = true;
    actionError = null;
    _notify();
    try {
      await operation();
      if (!_current(generation)) return false;
    } catch (error) {
      if (_current(generation)) {
        busy = false;
        actionError = error;
        if (error is ApiException && error.code == 'CONSENT_VERSION_MISMATCH') {
          target = null;
          await load(first: true);
        }
        _notify();
      }
      return false;
    }
    busy = false;
    page = null;
    target = null;
    _previewSequence++;
    await load(first: true);
    return true;
  }

  Future<bool> accept(String alias, bool eligible) {
    final value = target;
    return value == null
        ? Future.value(false)
        : _mutate(() => service.accept(value, alias, eligible));
  }

  Future<bool> decline(String id) => _mutate(() => service.decline(id));
  Future<bool> changeAlias(String id, String? alias) =>
      _mutate(() => service.alias(id, alias));
  Future<bool> leave(String id) => _mutate(() => service.leave(id));
  @override
  void dispose() {
    _disposed = true;
    _generation++;
    super.dispose();
  }
}
