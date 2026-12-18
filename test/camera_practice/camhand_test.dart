import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/camera_practice/coach.dart';
import 'package:sign_voice/features/learning/camera_practice/matcher.dart';
import 'package:sign_voice/features/learning/camera_practice/template.dart';

import 'camscore_test.dart' show clipFrom, templateFrom;

/// CAMHAND: one-handed signs do not need (or penalise) the other hand and may be
/// signed with either hand. Literal web results are in camscore-vectors.json
/// (see export_camscore_vectors.mjs); the web scorer is the source of truth.
void expectClip(NormalizedClip actual, NormalizedClip expected, String name) {
  expect(actual.mask, expected.mask, reason: '$name mask');
  expect(actual.capture.durationMs, closeTo(expected.capture.durationMs, 1e-9));
  expect(actual.capture.sourceFrames, expected.capture.sourceFrames);
  expect(actual.capture.maxHandGapMs, expected.capture.maxHandGapMs);
  expect(actual.fps, closeTo(expected.fps, 1e-9));
  for (var i = 0; i < actual.features.length; i++) {
    if (expected.mask[i] == 0 && expected.features[i].isNaN) continue;
    expect(
      actual.features[i],
      closeTo(expected.features[i], 1e-12),
      reason: '$name feature $i',
    );
  }
}

void main() {
  final vectors = jsonDecode(
    File('test/camera_practice/fixtures/camscore-vectors.json')
        .readAsStringSync(),
  ) as Map;
  final one = vectors['oneHand'] as Map;
  final chao = templateFrom(vectors['templates']['chao']);
  final reference = decodeTemplate(chao);
  NormalizedClip query(String name) => clipFrom(vectors['queries'][name]);

  test('CAMHAND templates are classified like web', () {
    expect(activeHandSlot(reference), 1);
    final active = one['active'] as Map;
    expect(active['chao'], 1);
    expect(active['correct'], isNull);
    var checked = 0;
    for (final entry in active.entries) {
      final template = entry.key == 'chao'
          ? chao
          : templateFrom(vectors['templates'][entry.key]);
      expect(
        activeHandSlot(decodeTemplate(template)),
        entry.value,
        reason: entry.key,
      );
      checked++;
    }
    expect(checked, greaterThan(10));
  });

  test(
    'CAMHAND windows, mirror, hand masks, bridging and trimming agree with web',
    () {
      final slot = activeHandSlot(reference)!;
      final kept = fillHandGaps(keepHand(reference, slot), slot);
      expectClip(kept, clipFrom(one['kept']), 'kept');
      final windows = one['windows'] as Map;
      List<(int, int)>? asRecords(List? w) =>
          w?.map((x) => ((x as List)[0] as int, x[1] as int)).toList();
      expect(handWindows(kept, true), asRecords(windows['trimmed']));
      expect(handWindows(kept, false), asRecords(windows['observed']));
      expect(
        signingWindows(kept, signingSpaceY),
        asRecords(windows['signing']),
      );
      final mirrored = mirrorClip(query('chaoLeft'));
      expectClip(mirrored, clipFrom(one['mirrored']), 'mirrored');
      expectClip(
        mirrorClip(mirrorClip(query('chaoLeft'))),
        query('chaoLeft'),
        'mirror twice',
      );
      final own = keepHand(mirrored, slot);
      expectClip(trimToHand(own, slot), clipFrom(one['trimmed']), 'trimmed');
      expectClip(
        trimToHand(fillHandGaps(own, slot), slot),
        clipFrom(one['trimmedBridged']),
        'trimmed and bridged',
      );
      // The inputs are never modified.
      expect(reference.mask, decodeTemplate(chao).mask);
    },
  );

  test('CAMHAND the owner passes with either hand, the other hand free', () {
    for (final name in [
      'chaoLeft',
      'chaoRight',
      'chaoLeftAlone',
      'chaoRightAlone',
    ]) {
      final result = matchSign(query(name), chao);
      expect(result.passed(.5), isTrue, reason: name);
      expect(result.components.containsKey('missingHand'), isFalse);
      expect(result.components['handShape'], greaterThan(.75));
    }
    for (final name in ['chaoRestingOnly', 'chaoRestingOnlyMirrored']) {
      expect(matchSign(query(name), chao).passed(.5), isFalse, reason: name);
    }
  });

  test(
    'CAMHAND a missing signing hand is reported without asking for both hands',
    () {
      final flicker = query('chaoLeft');
      // Hide the signing (left) hand in three of four frames.
      for (var t = 0; t < flicker.frames; t++) {
        if (t % 4 == 0) continue;
        for (var d = 0; d < 63; d++) {
          flicker.mask[t * 134 + d] = 0;
        }
        flicker.mask[t * 134 + 126] = flicker.mask[t * 134 + 127] = 0;
      }
      final result = matchSign(flicker, chao);
      expect(result.passed(.5), isFalse);
      expect(result.components.containsKey('missingHand'), isFalse);
      final advice = componentAdvice(
        result.components,
        reasons: result.reasons,
      );
      expect(advice, isNot(contains('cả hai tay')));
    },
  );

  test('CAMHAND genuinely two-handed signs still need both hands', () {
    final template = templateFrom(vectors['templates']['correct']);
    final both = matchSign(query('owner'), template);
    expect(both.passed(.5), isTrue);
    final single = query('owner');
    for (var t = 0; t < single.frames; t++) {
      for (var d = 63; d < 126; d++) {
        single.mask[t * 134 + d] = 0;
      }
      single.mask[t * 134 + 128] = single.mask[t * 134 + 129] = 0;
      single.features[t * 134 + 133] = 0;
    }
    final result = matchSign(single, template);
    expect(result.passed(.5), isFalse);
    expect(result.components['missingHand'], isNotNull);
  });

  test('CAMSF a held static sign passes at a fair shape; height, hold and pose each matter', () {
    final template = templateFrom(vectors['templates']['staticZero']);
    MatchResult run(String suffix) =>
        matchSign(query('staticZero$suffix'), template);
    final fair = run('Fair');
    expect(fair.passed(.5), isTrue);
    expect(fair.components['handShape'], inInclusiveRange(.8, .9));
    for (final suffix in ['High', 'Low', 'Blind']) {
      expect(run(suffix).score, lessThan(fair.score), reason: suffix);
    }
    expect(run('Flash').score, greaterThan(0));
    expect(run('Wrong').passed(.5), isFalse);
    // A perfect shape needs none of it.
    expect(run('Perfect').passed(.5), isTrue);
  });
}
