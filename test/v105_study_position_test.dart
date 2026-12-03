import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/features/learning/topic_learning_screen.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/services/learning/learning_service.dart';

import 'auth_fixtures.dart';
import 'v102_topic_round_test.dart' show WholeTopicService;

void main() {
  // Ordinals here are one-based; fixture IDs are zero-based.
  final cases = <(String, int, Object?, int, List<String>, List<String>)>[
    (
      'empty topic keeps saved identity',
      0,
      ['2', 'w-10'],
      10,
      ['2', 'w-10'],
      [],
    ),
    (
      'saved lesson already seen stays selected',
      23,
      ['2', 'w-10'],
      11,
      ['1', 'w-10'],
      ['1', 'w-11'],
    ),
    (
      'legacy page two word 11',
      23,
      ['2', 'w-10'],
      10,
      ['1', 'w-10'],
      ['1', 'w-11'],
    ),
    (
      'legacy page one word 10',
      23,
      ['1', 'w-9'],
      9,
      ['1', 'w-9'],
      ['1', 'w-10'],
    ),
    (
      'legacy page three word 21',
      43,
      ['3', 'w-20'],
      20,
      ['2', 'w-20'],
      ['2', 'w-21'],
    ),
    (
      'legacy page beyond new topic pages',
      43,
      ['5', 'w-40'],
      40,
      ['3', 'w-40'],
      ['3', 'w-41'],
    ),
    (
      'topic grows and word moves',
      63,
      ['1', 'w-40'],
      40,
      ['3', 'w-40'],
      ['3', 'w-41'],
    ),
    (
      'topic shrinks but word survives',
      13,
      ['8', 'w-10'],
      10,
      ['1', 'w-10'],
      ['1', 'w-11'],
    ),
    (
      'removed word returns safely to first unseen',
      13,
      ['8', 'removed'],
      5,
      ['1', 'w-5'],
      ['1', 'w-6'],
    ),
    (
      'page only uses old ten word offset',
      43,
      ['2'],
      10,
      ['1', 'w-10'],
      ['1', 'w-11'],
    ),
    ('out of bounds page only', 13, ['9999'], 5, ['1', 'w-5'], ['1', 'w-6']),
    ('missing key', 23, null, 5, ['1', 'w-5'], ['1', 'w-6']),
    ('wrong storage type', 23, 12, 5, ['1', 'w-5'], ['1', 'w-6']),
    ('empty position', 23, <String>[], 5, ['1', 'w-5'], ['1', 'w-6']),
    (
      'corrupted page retains valid identity',
      23,
      ['bad', 'w-10'],
      10,
      ['1', 'w-10'],
      ['1', 'w-11'],
    ),
    (
      'negative page without identity',
      23,
      ['-2', ''],
      5,
      ['1', 'w-5'],
      ['1', 'w-6'],
    ),
    (
      'huge page without identity',
      23,
      ['9999999999999999999999'],
      5,
      ['1', 'w-5'],
      ['1', 'w-6'],
    ),
  ];
  for (final (name, count, position, seenCount, expected, afterNext) in cases) {
    testWidgets('V105 $name', (tester) async {
      SharedPreferences.setMockInitialValues({});
      final auth = await authenticatedProvider();
      addTearDown(auth.dispose);
      final key =
          'signvoice.study.v1:${auth.user!.id}:${DemoLearningService.topicId}';
      final seen = List.generate(seenCount, (i) => 'w-$i');
      SharedPreferences.setMockInitialValues({
        '$key:position': ?position,
        '$key:seen': seen,
      });
      tester.view.physicalSize = const Size(1440, 1000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      await tester.pumpWidget(
        MultiProvider(
          providers: [
            ChangeNotifierProvider<AuthProvider>.value(value: auth),
            Provider<LearningService>.value(value: WholeTopicService(count)),
          ],
          child: const MaterialApp(
            home: TopicLearningScreen(
              topicId: DemoLearningService.topicId,
              study: true,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      final prefs = await SharedPreferences.getInstance();
      expect(prefs.getStringList('$key:position'), expected);
      expect(prefs.getStringList('$key:seen'), seen);
      if (afterNext.isNotEmpty) {
        await tester.ensureVisible(find.text('Bài tiếp theo').first);
        await tester.tap(find.text('Bài tiếp theo').first);
        await tester.pumpAndSettle();
        expect(prefs.getStringList('$key:position'), afterNext);
      }
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pumpAndSettle();
    });
  }
}
