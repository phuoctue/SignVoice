import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/features/learning/topic_learning_screen.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_api_model.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/services/learning/learning_service.dart';

import 'v102_topic_round_test.dart' show WholeTopicService;
import 'auth_fixtures.dart';

class RecoveringService extends WholeTopicService {
  RecoveringService({this.failures = 1}) : super(23);
  int failures;
  Completer<void>? lookup;
  Completer<void>? policyLookup;
  bool lookupRequested = false;
  bool failPolicy = false;
  @override
  Future<CameraPolicy> getCameraPolicy() async {
    await policyLookup?.future;
    if (failPolicy) throw Exception('transient policy failure');
    return super.getCameraPolicy();
  }

  @override
  Future<LearningPage> topic(
    String id, {
    int page = 1,
    String stage = 'ALL',
    String? assignmentId,
  }) async {
    if (page == 1) {
      if (failures > 0) {
        failures--;
        throw Exception('transient migration lookup failure');
      }
      if (lookup != null) {
        lookupRequested = true;
        await lookup!.future;
      }
    }
    return super.topic(id, page: page, stage: stage);
  }
}

void main() {
  for (final (refresh, failures, delayed, delayedPolicy, policyFailure) in [
    (false, 1, false, false, false),
    (true, 1, false, false, false),
    (true, 2, true, false, false),
    (true, 1, false, true, false),
    (true, 1, false, false, true),
  ]) {
    testWidgets(
      'migration ${refresh ? "refresh" : "retry"} preserves seen identity, failures=$failures delayed=$delayed policy=$delayedPolicy policyFailure=$policyFailure',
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
        final service = RecoveringService(failures: failures);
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
        final prefs = await SharedPreferences.getInstance();
        expect(prefs.getStringList('$key:position'), ['2', 'w-10']);
        for (var attempt = 1; attempt <= failures; attempt++) {
          if (delayed && attempt == failures) {
            service.lookup = Completer<void>();
          }
          if (delayedPolicy) service.policyLookup = Completer<void>();
          service.failPolicy = policyFailure;
          await tester.tap(
            refresh ? find.byTooltip('Làm mới') : find.text('Thử lại').first,
          );
          if (service.policyLookup != null) {
            await tester.pump();
            expect(prefs.getStringList('$key:position'), ['2', 'w-10']);
            expect(find.text('Bài tiếp theo'), findsNothing);
            service.policyLookup!.complete();
          }
          if (service.lookup != null) {
            await tester.pump();
            expect(service.lookupRequested, isTrue);
            expect(prefs.getStringList('$key:position'), ['2', 'w-10']);
            expect(
              find.text('Bài tiếp theo'),
              findsNothing,
              reason: 'no progression while migration lookup is pending',
            );
            service.lookup!.complete();
          }
          await tester.pumpAndSettle();
          if (policyFailure) {
            expect(prefs.getStringList('$key:position'), ['2', 'w-10']);
            service.failPolicy = false;
            final retryPolicy = find.text('Tải lại chính sách camera');
            await tester.ensureVisible(retryPolicy);
            await tester.tap(retryPolicy);
            await tester.pumpAndSettle();
          }
          expect(
            prefs.getStringList('$key:position'),
            attempt < failures ? ['2', 'w-10'] : ['1', 'w-10'],
          );
        }
        await tester.ensureVisible(find.text('Bài tiếp theo').first);
        await tester.tap(find.text('Bài tiếp theo').first);
        await tester.pumpAndSettle();
        expect(prefs.getStringList('$key:position'), ['1', 'w-11']);
        expect(tester.takeException(), isNull);
      },
    );
  }
}
