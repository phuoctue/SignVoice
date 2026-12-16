import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/features/learning/sentence_camera_review_screen.dart';
import 'package:sign_voice/features/learning/topic_learning_screen.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/learning/study_cursor.dart';

import 'auth_fixtures.dart';

class WholeTopicService extends DemoLearningService {
  WholeTopicService(this.count) {
    enrolled = true;
  }
  final int count;
  @override
  Future<StudyCursor?> studyCursor(
    String topicId, {
    String? entryId,
    String? assignmentId,
  }) async {
    if (entryId == null) return null;
    final index = words.indexWhere((word) => word['_id'] == entryId);
    if (index < 0) return null;
    return StudyCursor.fromJson({
      'entryId': entryId,
      'version': 0,
      'page': index ~/ 20 + 1,
      'ordinal': index + 1,
      'pageSize': 20,
    });
  }

  @override
  List<LearningRecord> get words => List.generate(
    count,
    (i) => {
      '_id': 'w-$i',
      'word': 'Word $i',
      'stage': 'LEARNING',
      'cameraExempt': true,
    },
  );
  @override
  Future<LearningPage> topic(
    String id, {
    int page = 1,
    String stage = 'ALL',
    String? assignmentId,
  }) async => LearningPage(
    items: words.skip((page - 1) * 20).take(20).toList(),
    page: page,
    pages: (count / 20).ceil(),
    pageSize: 20,
    total: count,
    summary: {'total': count, 'learning': count, 'remembered': 0},
    topic: {'name': 'V102 whole topic'},
    enrolled: true,
  );
}

void main() {
  for (final count in [13, 23]) {
    testWidgets(
      'V102 all $count lessons before end-of-topic review covering the entire round',
      (tester) async {
        SharedPreferences.setMockInitialValues({});
        tester.view.physicalSize = const Size(1440, 1000);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        final auth = await authenticatedProvider();
        addTearDown(auth.dispose);
        final service = WholeTopicService(count);
        await tester.pumpWidget(
          MultiProvider(
            providers: [
              ChangeNotifierProvider<AuthProvider>.value(value: auth),
              Provider<LearningService>.value(value: service),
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
        for (var i = 0; i < count; i++) {
          expect(
            find.byType(TopicSentenceCameraReviewScreen),
            findsNothing,
            reason: 'End-of-topic review must wait for lesson $count',
          );
          final next = find
              .text(
                i == count - 1
                    ? '\u00d4n theo c\u00e2u'
                    : 'B\u00e0i ti\u1ebfp theo',
              )
              .first;
          await tester.ensureVisible(next);
          await tester.tap(next);
          await tester.pumpAndSettle();
        }
        expect(find.byType(TopicSentenceCameraReviewScreen), findsOneWidget);
        expect(find.text('0/$count'), findsOneWidget);
        expect(tester.takeException(), isNull);
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pumpAndSettle();
      },
    );
  }
}
