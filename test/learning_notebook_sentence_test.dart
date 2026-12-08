import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:video_player_platform_interface/video_player_platform_interface.dart';
import 'package:sign_voice/features/learning/sentence_unit_screen.dart';
import 'package:sign_voice/services/learning/sentence_service.dart';

import 'sentence_fixtures.dart';
import 'sign_video_dialog_test.dart' show FakeSignPlayer;

class NotebookSentenceService extends FakeSentenceService {
  @override
  Future<TopicSentencesData> reviewDue({String? topicId}) =>
      listTopicSentences(topicId!);
  @override
  Future<SentenceExerciseData> startReviewExercise(
    String unitId,
    SentenceExerciseType type,
  ) => startExercise(unitId, type);
}

void main() {
  testWidgets('review opens the sentence unit selected from the queue', (
    tester,
  ) async {
    final previousPlayer = VideoPlayerPlatform.instance;
    VideoPlayerPlatform.instance = FakeSignPlayer();
    addTearDown(() => VideoPlayerPlatform.instance = previousPlayer);
    tester.view.physicalSize = const Size(360, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final service = NotebookSentenceService();
    await tester.pumpWidget(
      Provider<SentenceService>.value(
        value: service,
        child: MaterialApp(
          theme: ThemeData.dark(),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context)
                .copyWith(textScaler: const TextScaler.linear(1.5)),
            child: child!,
          ),
          home: const SentenceUnitScreen(
            topicId: kSentenceTopicId,
            reviewOnly: true,
            initialUnitId: kSentenceUnit2Id,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(service.startedExercises.single.unitId, kSentenceUnit2Id);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox());
    await tester.pumpAndSettle();
  });
}
