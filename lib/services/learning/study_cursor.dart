import 'package:flutter/foundation.dart';

import '../api/api_exception.dart';
import 'learning_service.dart';

class StudyCursor {
  StudyCursor.fromJson(Map<String, dynamic> data)
    : entryId = data['entryId'] as String?,
      version = _number(data, 'version', 0),
      page = _number(data, 'page', 1),
      ordinal = _number(data, 'ordinal', 0),
      pageSize = _number(data, 'pageSize', 1);

  final String? entryId;
  final int version, page, ordinal, pageSize;

  static int _number(Map<String, dynamic> data, String key, int minimum) {
    final value = data[key];
    if (value is! int || value < minimum) {
      throw FormatException('Invalid cursor $key');
    }
    return value;
  }
}

/// Serializes writes; a stale or offline client must explicitly resolve conflicts.
class StudyCursorSync extends ChangeNotifier {
  StudyCursorSync(this.service, this.topicId, {this.assignmentId});
  final LearningService service;
  final String topicId;
  final String? assignmentId;
  StudyCursor? current, conflict;
  String status = '';
  bool _loaded = false, _disposed = false, _saving = false;
  String? _pending;

  Future<StudyCursor?> load() async {
    try {
      final value = await service.studyCursor(
        topicId,
        assignmentId: assignmentId,
      );
      if (_disposed) return null;
      current = value;
      _loaded = true;
      return value;
    } catch (_) {
      if (!_disposed) status = 'Ngoại tuyến · vị trí đang chờ đồng bộ.';
      return null;
    }
  }

  Future<void> save(String entryId) async {
    if (_disposed) return;
    _pending = entryId;
    if (_saving || conflict != null) return;
    _saving = true;
    try {
      while (_pending != null && !_disposed && conflict == null) {
        final target = _pending!;
        _pending = null;
        if (!_loaded) {
          await load();
          if (_disposed) return;
          if (!_loaded) {
            _pending = target;
            break;
          }
          if (current != null &&
              current!.version > 0 &&
              current!.entryId != target) {
            conflict = current;
            _pending = target;
            break;
          }
        }
        if (current?.entryId == target && current!.version > 0) {
          status = 'Đã lưu vị trí';
          continue;
        }
        try {
          final saved = await service.saveStudyCursor(
            topicId,
            target,
            current?.version ?? 0,
            assignmentId: assignmentId,
          );
          if (_disposed) return;
          current = saved;
          status = 'Đã lưu vị trí';
        } on ApiException catch (error) {
          if (_disposed) return;
          _pending ??= target;
          if (error.code == 'CURSOR_CONFLICT' && error.details != null) {
            conflict = StudyCursor.fromJson(error.details!);
            status = '';
          } else {
            status = 'Chưa đồng bộ · vị trí đang chờ đồng bộ.';
          }
          break;
        } catch (_) {
          if (_disposed) return;
          _pending ??= target;
          status = 'Chưa đồng bộ · vị trí đang chờ đồng bộ.';
          break;
        }
      }
    } finally {
      _saving = false;
      if (!_disposed) notifyListeners();
    }
  }

  StudyCursor? useSaved() {
    final value = conflict;
    current = value ?? current;
    conflict = null;
    _pending = null;
    status = 'Đã dùng vị trí đã lưu';
    notifyListeners();
    return value;
  }

  void continueHere() {
    current = conflict ?? current;
    conflict = null;
    notifyListeners();
  }

  @override
  void dispose() {
    if (_disposed) return;
    _disposed = true;
    _pending = null;
    super.dispose();
  }
}
