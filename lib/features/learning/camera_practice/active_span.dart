import 'dart:math' as math;

import 'template.dart';

/// Pilot movement trimming; two context frames preserve onset and ending.
class ActiveSpan {
  ActiveSpan({this.motion = 'dynamic', this.stopOnPause = true});
  final String motion;
  final bool stopOnPause;
  final _buffer = <LandmarkSample>[];
  LandmarkSample? _previous;
  int _first = -1, _last = -1;
  bool _sawHands = false, _complete = false;
  bool push(LandmarkSample frame, double aspect) {
    if (_complete) {
      return true;
    }
    if (!frame.timestampMs.isFinite ||
        (_previous != null && frame.timestampMs <= _previous!.timestampMs)) {
      throw const FormatException('INVALID_LANDMARK_TIMING');
    }
    final present = frame.hands.any((h) => h?.length == 21);
    _sawHands |= present;
    var movement = 0.0;
    for (var s = 0; s < 2; s++) {
      final current = frame.hands[s], previous = _previous?.hands[s];
      if (current == null || previous == null) {
        continue;
      }
      for (var j = 0; j < 21; j++) {
        final a = (current[j][0] - previous[j][0]) * aspect,
            b = current[j][1] - previous[j][1],
            c = (current[j][2] - previous[j][2]) * aspect;
        movement = math.max(movement, math.sqrt(a * a + b * b + c * c));
      }
    }
    _buffer.add(frame);
    final index = _buffer.length - 1;
    if (present && movement > (motion == 'static' ? 0.00005 : 0.003)) {
      if (_first < 0) {
        _first = math.max(0, index - 2);
      }
      _last = index;
    }
    _previous = frame;
    if (_first < 0) {
      if (_buffer.length > 3) {
        _buffer.removeAt(0);
      }
    } else if (frame.timestampMs - _buffer[_first].timestampMs >= 8000 ||
        _buffer.length >= 160 ||
        (stopOnPause &&
            _last >= 0 &&
            frame.timestampMs - _buffer[_last].timestampMs >= 900)) {
      _complete = true;
    }
    return _complete;
  }

  ({List<LandmarkSample> frames, double durationMs, List<String> reasons})
  finish() {
    final selected = _first < 0
        ? <LandmarkSample>[]
        : _buffer.sublist(_first, math.min(_last + 3, _buffer.length));
    final frames = selected
        .where((f) => f.timestampMs - selected.first.timestampMs <= 8000)
        .toList();
    final duration = frames.length > 1
        ? frames.last.timestampMs - frames.first.timestampMs
        : 0.0;
    return (
      frames: frames,
      durationMs: duration,
      reasons: [
        if (_first < 0) _sawHands ? 'FROZEN_INPUT' : 'NO_HANDS',
        // Four observed samples plus 250ms reject flashes without fixing tempo.
        if (duration < 250 || frames.length < 2) 'TOO_SHORT',
      ],
    );
  }

  void clear() {
    _buffer.clear();
    _previous = null;
    _first = _last = -1;
    _sawHands = false;
    _complete = false;
  }
}
