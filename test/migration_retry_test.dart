import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/features/learning/topic_learning_screen.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/services/learning/learning_service.dart';

import 'v102_topic_round_test.dart' show WholeTopicService;
import 'auth_fixtures.dart';

class RecoveringService extends WholeTopicService {
  RecoveringService() : super(23);
  bool failOnce = true;
  @override
  Future<LearningPage> topic(
    String id, {
    int page = 1,
    String stage = 'ALL',
  }) async {
    if (page == 1 && failOnce) {
      failOnce = false;
      throw Exception('one transient migration lookup failure');
    }
    return super.topic(id, page: page, stage: stage);
  }
}

void main() {
  testWidgets(
    'V106 migration retry must preserve already-seen saved word identity',
    (tester) async {
      SharedPreferences.setMockInitialValues({});
      final auth = await authenticatedProvider();
      addTearDown(auth.dispose);
      final key =
          'signvoice.study.v1:${auth.user!.id}:${DemoLearningService.topicId}';
      SharedPreferences.setMockInitialValues({
        '$key:position': ['2', 'w-10'],
        '$key:seen': List.generate(11, (i) => 'w-$i'),
      });
      tester.view.physicalSize = const Size(1440, 1000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      await tester.pumpWidget(
        MultiProvider(
          providers: [
            ChangeNotifierProvider<AuthProvider>.value(value: auth),
            Provider<LearningService>.value(value: RecoveringService()),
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
      expect(prefs.getStringList('$key:position'), ['2', 'w-10']);
      await tester.tap(find.text('Thử lại').first);
      await tester.pumpAndSettle();
      expect(
        prefs.getStringList('$key:position'),
        ['1', 'w-10'],
        reason: 'retry must complete migration before choosing/persisting a different word',
      );
    },
  );
}
