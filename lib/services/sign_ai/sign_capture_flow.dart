enum SignPhase { idle, countdown, capturing, recognising, results, paused }

/// MediaPipe wrist, MCP, PIP and tip distances work in either mirror direction.
int fingerChoice(List<dynamic> hands) {
  if (hands.length != 1 || hands.first is! List) return 0;
  final hand = hands.first as List;
  if (hand.length != 21) return 0;
  for (final p in hand) {
    if (p is! List ||
        p.length < 2 ||
        p[0] is! num ||
        p[1] is! num ||
        !p[0].isFinite ||
        !p[1].isFinite) {
      return 0;
    }
  }
  double distanceSquared(int a, int b) {
    final dx = (hand[a][0] as num) - (hand[b][0] as num);
    final dy = (hand[a][1] as num) - (hand[b][1] as num);
    return (dx * dx + dy * dy).toDouble();
  }

  var count = 0;
  for (var base = 5; base <= 17; base += 4) {
    final pip = base + 1, tip = base + 3;
    final extended =
        distanceSquared(0, tip) > 1.25 * distanceSquared(0, pip) &&
        distanceSquared(base, tip) > 2 * distanceSquared(base, pip);
    if (extended) {
      if (base != 5 + count * 4 || count == 3) return 0;
      count++;
    }
  }
  return count;
}

class SignCaptureFlow {
  SignPhase phase = SignPhase.idle;
  num countdown = 0;
  int choice = 0;
  int _since = 0, _last = 0;
  double get progress => choice == 0 ? 0 : ((_last - _since) / 700).clamp(0, 1);

  void start({int durationMs = 3000}) {
    phase = SignPhase.countdown;
    countdown = durationMs % 1000 == 0 ? durationMs ~/ 1000 : durationMs / 1000;
    choice = 0;
  }

  void tick() {
    if (phase != SignPhase.countdown) return;
    countdown = countdown.ceil() - 1;
    if (countdown == 0) {
      phase = SignPhase.capturing;
    }
  }

  void finishCapture() {
    if (phase == SignPhase.capturing) phase = SignPhase.recognising;
  }

  void showResults() {
    if (phase == SignPhase.recognising) phase = SignPhase.results;
  }

  void pause() {
    if (phase == SignPhase.countdown) phase = SignPhase.paused;
  }

  void stop() {
    phase = SignPhase.idle;
    choice = 0;
    countdown = 0;
  }

  /// Return a one-based choice only after consecutive, fresh observations.
  int observe(List<dynamic> hands, int ms, int available) {
    if (phase != SignPhase.results) return 0;
    final fingers = fingerChoice(hands);
    final next = fingers <= available ? fingers : 0;
    // Allow a slow CPU detector (~3 Hz), still requiring at least three samples.
    if (choice != next || ms < _last || ms - _last > 400) _since = ms;
    choice = next;
    _last = ms;
    if (progress < 1) return 0;
    choice = 0;
    return next;
  }
}
