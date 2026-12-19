import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/services/sign_ai/sign_capture_flow.dart';

List<List<double>> handPose(int count, {bool mirror = false}) {
  final hand = List.generate(21, (_) => [.5, .9]);
  for (var i = 0; i < 4; i++) {
    final x = .35 + i * .1;
    for (var joint = 0; joint < 4; joint++) {
      hand[5 + 4 * i + joint] = [
        mirror ? 1 - x : x,
        i < count || joint < 2 ? .6 - joint * .1 : .55 + (joint - 2) * .1,
      ];
    }
  }
  return hand;
}

void main() {
  test('one hand, left/right and mirrored, with or without thumb', () {
    for (final mirror in [false, true]) {
      for (var n = 0; n <= 4; n++) {
        final hand = handPose(n, mirror: mirror);
        expect(fingerChoice([hand]), n == 4 ? 0 : n);
        hand[4] = [.05, .1];
        expect(fingerChoice([hand]), n == 4 ? 0 : n);
      }
    }
  });

  test('rejects incomplete, noisy, multiple and wrong finger poses', () {
    final hand = handPose(2);
    expect(fingerChoice([]), 0);
    expect(fingerChoice([hand, hand]), 0);
    expect(fingerChoice([hand.sublist(1)]), 0);
    hand[8] = [.35, .61];
    expect(fingerChoice([hand]), 0);
    hand[8] = [.35, double.nan];
    expect(fingerChoice([hand]), 0);
    expect(fingerChoice([List.filled(21, null)]), 0);
  });

  test('countdown pauses and restarts, capture cannot select a result', () {
    final flow = SignCaptureFlow();
    expect(flow.phase, SignPhase.idle);
    flow.start();
    flow.tick();
    expect(flow.countdown, 2);
    flow.pause();
    flow.tick();
    expect(flow.phase, SignPhase.paused);
    flow.start();
    expect(flow.countdown, 3);
    for (var i = 0; i < 3; i++) {
      flow.tick();
    }
    flow.pause();
    expect(flow.phase, SignPhase.capturing);
    for (var t = 0; t < 1000; t += 100) {
      expect(flow.observe([handPose(1)], t, 3), 0);
    }
    flow.finishCapture();
    expect(flow.phase, SignPhase.recognising);
    expect(flow.observe([handPose(1)], 1000, 3), 0);
    flow.showResults();
    expect(flow.phase, SignPhase.results);
    expect(flow.observe([handPose(1)], 1100, 3), 0);
    expect(flow.progress, 0);
    flow.stop();
    flow.tick();
    expect(flow.phase, SignPhase.idle);
  });

  test('only a continuous 700ms hold of an available rank can select', () {
    final flow = SignCaptureFlow()
      ..start()
      ..tick()
      ..tick()
      ..tick()
      ..finishCapture()
      ..showResults();
    int pose(int n, int ms) => flow.observe([handPose(n)], ms, 2);
    expect(pose(3, 0), 0);
    expect(flow.choice, 0);
    expect(pose(2, 100), 0);
    expect(pose(2, 300), 0);
    expect(flow.progress, greaterThan(0));
    expect(pose(1, 400), 0);
    expect(flow.progress, 0);
    expect(pose(2, 500), 0);
    expect(pose(2, 950), 0);
    expect(flow.progress, 0);
    for (var t = 1050; t < 1650; t += 100) {
      expect(pose(2, t), 0);
    }
    expect(pose(2, 1650), 2);
    expect(pose(2, 1750), 0);
    expect(pose(2, 2100), 0);
    expect(pose(2, 2450), 2);
  });
}
