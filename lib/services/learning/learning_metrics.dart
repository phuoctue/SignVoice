import 'dart:convert';

import '../api/api_exception.dart';

class _State {
  _State(this.at);
  final int at;
  bool started = false, completed = false, failed = false;
}

/// Local only: request keys stay in memory and never enter samples or logs.
class LearningMetrics {
  LearningMetrics({int Function()? clock, this.log})
    : _clock = clock ?? (() => DateTime.now().millisecondsSinceEpoch);
  final int Function() _clock;
  final void Function(String)? log;
  final _rows = <({int at, Map<String, dynamic> sample})>[];
  final _states = <String, _State>{};
  int _minute = -1, _used = 0;
  int _generation = 0;
  void clear() {
    _generation++;
    _rows.clear();
    _states.clear();
    _minute = -1;
    _used = 0;
  }

  void _prune(int now) {
    _rows.removeWhere((row) => now - row.at >= 3600000);
    _states.removeWhere((_, state) => now - state.at >= 3600000);
  }

  List<Map<String, dynamic>> snapshot() {
    _prune(_clock());
    return _rows
        .map(
          (row) => <String, dynamic>{
            ...row.sample,
            'events': List<String>.from(row.sample['events'] as List),
          },
        )
        .toList();
  }

  _State _state(String key, int now) {
    if (!_states.containsKey(key)) {
      if (_states.length >= 500) _states.remove(_states.keys.first);
      _states[key] = _State(now);
    }
    return _states[key]!;
  }

  Future<T> request<T>(
    String rawPath,
    String method,
    dynamic body,
    Future<T> Function() operation,
  ) async {
    final path = rawPath.replaceFirst(RegExp(r'^/api/v1'), '').split('?').first;
    if (!path.startsWith('/learning/') || path.length > 2048) {
      return operation();
    }
    final now = _clock();
    _prune(now);
    final input = body is Map ? body : const {};
    final rawReceipt = input['exerciseId'] is String
        ? input['exerciseId'] as String
        : '';
    final receipt = rawReceipt.length > 128
        ? rawReceipt.substring(0, 128)
        : rawReceipt;
    var flow = 'other';
    var start = false;
    String? complete;
    bool matches(String pattern) => RegExp(pattern).hasMatch(path);
    if (path.endsWith('/cursor')) flow = 'resume';
    if (matches(r'^/learning/topics/[^/]+/start$') && method == 'POST') {
      flow = 'topic';
      start = true;
    }
    if (matches(r'^/learning/words/[^/]+/progress$') &&
        method == 'PATCH' &&
        input['stage'] == 'REMEMBERED') {
      flow = 'word';
      start = true;
      complete = 'lesson_completed';
    }
    if ((matches(r'^/learning/topics/[^/]+/quiz$') ||
            path == '/learning/review/start') &&
        method == 'POST') {
      flow = 'review';
      start = true;
    }
    if (matches(r'^/learning/quizzes/[^/]+/submit$') && method == 'POST') {
      flow = 'review';
      complete = 'review_completed';
    }
    if (matches(r'^/learning/sentences/[^/]+/(exercises|answer)$') &&
        method == 'POST') {
      flow =
          input['mode'] == 'REVIEW' ||
              _states.containsKey('sentence-review:$receipt')
          ? 'sentence_review'
          : 'sentence';
      start = path.endsWith('/exercises');
      complete = start
          ? null
          : flow == 'sentence_review'
          ? 'review_completed'
          : 'lesson_completed';
    }
    if (matches(r'^/learning/topics/[^/]+/practice-sessions$') &&
        method == 'POST') {
      flow = 'practice';
      start = true;
    }
    if (matches(r'^/learning/practice-sessions/[^/]+/complete$') &&
        method == 'POST') {
      flow = 'practice';
      complete = input['skipRemaining'] == true ? null : 'lesson_completed';
    }
    final minute = now ~/ 60000;
    if (_minute != minute) {
      _minute = minute;
      _used = 0;
    }
    if (_used++ >= 60) return operation();
    final key = '$method:$path:$receipt';
    final state = _state(key, now);
    final events = <String>[];
    final sample = <String, dynamic>{
      'version': 1,
      'platform': 'flutter',
      'flow': flow,
      'events': events,
      'error': 'none',
      'retry': state.failed,
    };
    late T result;
    final generation = _generation;
    Object? failure;
    StackTrace? trace;
    try {
      result = await operation();
    } catch (error, stack) {
      failure = error;
      trace = stack;
    }
    if (generation != _generation) {
      if (failure != null) Error.throwWithStackTrace(failure, trace!);
      return result;
    }
    final raw = failure == null && result is Map ? result as Map : const {};
    final output = raw['data'] is Map ? raw['data'] as Map : raw;
    final resource =
        output['_id'] ??
        output['id'] ??
        output['exerciseId'] ??
        output['sessionId'];
    if (failure == null &&
        flow == 'sentence_review' &&
        start &&
        resource is String) {
      _state(
        'sentence-review:${resource.length > 128 ? resource.substring(0, 128) : resource}',
        now,
      );
    }
    final started = start && resource is String
        ? _state(
            '$key:start:${resource.length > 128 ? resource.substring(0, 128) : resource}',
            now,
          )
        : state;
    if (start && !started.started) {
      if (!state.started || sample['retry'] != true) {
        events.add('learning_started');
      }
      started.started = true;
      state.started = true;
    }
    if (failure == null &&
        start &&
        complete == null &&
        !identical(started, state)) {
      state.started = false;
    }
    if (failure != null) {
      state.failed = true;
      events.add('request_failed');
      final status = failure is ApiException ? failure.statusCode : null;
      sample['error'] = status == 409
          ? 'conflict'
          : status == 429
          ? 'rate_limited'
          : status != null && status >= 500
          ? 'unavailable'
          : status == 401 || status == 403
          ? 'auth'
          : status != null
          ? 'invalid'
          : 'network';
      if (flow == 'resume' &&
          failure is ApiException &&
          failure.code == 'CURSOR_CONFLICT') {
        events.add('resume_conflict');
      }
    } else {
      state.failed = false;
      if (complete != null && !state.completed && output['replayed'] != true) {
        events.add(complete);
        state.completed = true;
      }
    }
    _rows.add((at: now, sample: sample));
    if (_rows.length > 500) _rows.removeAt(0);
    try {
      log?.call('SIGNVOICE_LEARNING ${jsonEncode(sample)}');
    } catch (_) {
      /* Metrics never interrupt learning. */
    }
    if (failure != null) Error.throwWithStackTrace(failure, trace!);
    return result;
  }
}
