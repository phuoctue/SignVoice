import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/features/learning/review_quiz_screen.dart';
import 'package:sign_voice/features/recognition/live_camera_screen.dart';
import 'package:sign_voice/l10n/app_localizations.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/sign_ai/camera_types.dart';

import 'review_quiz_camera_test.dart' show QuizService;

class _Camera implements SignCamera {
  bool closed = false;
  int starts = 0;
  @override
  bool get front => true;
  @override
  double get aspectRatio => 4 / 3;
  @override
  Future<void> initialize() async {}
  @override
  Widget preview() => const Text('Pending health preview');
  @override
  Future<void> start(
    void Function(CapturedFrame) onFrame,
    bool Function() ready,
  ) async {
    starts++;
  }

  @override
  Future<void> close() async {
    closed = true;
  }
}

class _HealthClient extends MockClient {
  _HealthClient(super.fn);
  bool closed = false;
  @override
  void close() {
    closed = true;
    super.close();
  }
}

void main() {
  for (final quiz in [false, true]) {
    for (final exit in ['stop', 'pause', 'hidden', 'dispose']) {
      for (final lateFailure in [false, true]) {
        testWidgets(
          '${quiz ? 'quiz' : 'live'} cancels health on $exit, ignores late ${lateFailure ? 'failure' : 'success'}',
          (tester) async {
            SharedPreferences.setMockInitialValues({});
            final health = Completer<http.Response>();
            var gets = 0, posts = 0, sockets = 0;
            final client = _HealthClient((request) {
              if (request.method == 'POST') {
                posts++;
                throw StateError('No late ticket');
              }
              gets++;
              return health.future;
            });
            final camera = _Camera();
            await http.runWithClient(() async {
              await tester.pumpWidget(
                Provider<LearningService>.value(
                  value: QuizService(),
                  child: MaterialApp(
                    locale: const Locale('vi'),
                    localizationsDelegates:
                        AppLocalizations.localizationsDelegates,
                    supportedLocales: AppLocalizations.supportedLocales,
                    home: quiz
                        ? ReviewQuizScreen(
                            quizId: 'quiz',
                            cameraFactory: ({required front}) => camera,
                            channelFactory: (_) {
                              sockets++;
                              throw StateError('No late socket');
                            },
                          )
                        : LiveCameraScreen(
                            cameraFactory: ({required front}) => camera,
                            channelFactory: (_) {
                              sockets++;
                              throw StateError('No late socket');
                            },
                          ),
                  ),
                ),
              );
              await tester.pumpAndSettle();
              final context = tester.element(
                find.byType(quiz ? ReviewQuizScreen : LiveCameraScreen),
              );
              final l10n = AppLocalizations.of(context);
              final start = find.text(
                quiz
                    ? l10n.learnOpenRecognitionCamera
                    : l10n.restAllowCameraButton,
              );
              await tester.ensureVisible(start);
              await tester.tap(start);
              for (var i = 0; i < 5; i++) {
                await tester.pump();
              }
              expect(gets, 1);
              expect(find.text('Pending health preview'), findsOneWidget);
              if (exit == 'stop') {
                final stop = find.text(
                  quiz ? l10n.learnStopCamera : l10n.restStopCamera,
                );
                await tester.ensureVisible(stop);
                await tester.tap(stop);
              } else if (exit == 'dispose') {
                await tester.pumpWidget(const SizedBox());
              } else {
                tester.binding.handleAppLifecycleStateChanged(
                  exit == 'pause'
                      ? AppLifecycleState.paused
                      : AppLifecycleState.hidden,
                );
              }
              await tester.pumpAndSettle();
              expect(camera.closed, isTrue);
              expect(client.closed, isTrue);
              expect(camera.starts, 0);
              expect(find.text('Pending health preview'), findsNothing);
              if (lateFailure) {
                health.completeError(http.ClientException('late failure'));
              } else {
                health.complete(http.Response('ok', 200));
              }
              await tester.pumpAndSettle();
              await tester.pump(const Duration(seconds: 70));
              expect(posts, 0);
              expect(sockets, 0);
              expect(camera.starts, 0);
              expect(tester.takeException(), isNull);
              await tester.pumpWidget(const SizedBox());
              tester.binding.handleAppLifecycleStateChanged(
                AppLifecycleState.resumed,
              );
            }, () => client);
          },
        );
      }
    }
  }
}
