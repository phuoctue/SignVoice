import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_api_model.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_controller.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_panel.dart';
import 'package:sign_voice/features/learning/camera_practice/guidance.dart';
import 'package:sign_voice/features/learning/camera_practice/landmark_frame.dart';
import 'package:sign_voice/features/learning/camera_practice/matcher.dart';
import 'package:sign_voice/features/learning/camera_practice/quality.dart';
import 'package:sign_voice/features/learning/camera_practice/template.dart';
import 'package:sign_voice/l10n/l10n.dart';

import 'camscore_test.dart' show templateFrom;
import 'controller_test.dart';

/// X9: pre-check, live chips, recovery and hand-aware advice. Web twin: app/camera-guidance.test.ts.
class _TemplateService extends CameraService {
  _TemplateService(this.template);
  final SignTemplate template;
  @override
  Future<SignTemplate> getSignTemplate(SignTemplateRef ref) async => template;
}

LandmarkFrame _frame({
  List<List<List<double>>?> hands = const [null, null],
  double visibility = .9,
  double handX = .5,
}) => LandmarkFrame(
  timestampMs: 0,
  aspect: 9 / 16,
  hands: [
    for (final h in hands)
      h == null
          ? null
          : [
              for (final _ in h) [handX, .5, 0.0],
            ],
  ],
  pose: List.generate(33, (_) => [.5, .5, 0, visibility]),
);

List<List<double>> _hand() => List.generate(21, (_) => [.5, .5, 0.0]);

void main() {
  final vectors = jsonDecode(
    File('test/camera_practice/fixtures/camscore-vectors.json')
        .readAsStringSync(),
  ) as Map;
  final chao = templateFrom(vectors['templates']['chao']);
  final both = templateFrom(vectors['templates']['correct']);

  setUpAll(() async {
    final artifacts = File(Platform.resolvedExecutable).parent.parent.parent;
    final font = FontLoader('Roboto');
    final bytes = await File.fromUri(
      artifacts.uri.resolve('material_fonts/roboto-regular.ttf'),
    ).readAsBytes();
    font.addFont(Future.value(ByteData.sublistView(bytes)));
    await font.load();
  });

  test('X9 pre-check follows the v2 one-hand classification', () {
    expect(handsNeededOf(chao), HandsNeeded.one);
    expect(handsNeededOf(both), HandsNeeded.two);
  });

  test('X9 live chips: one hand sign never asks for a second hand', () {
    final h = _hand();
    for (final hands in [
      [h, null],
      [null, h],
    ]) {
      final hints = liveHints(_frame(hands: hands), HandsNeeded.one);
      expect(hints.hands, LiveHands.ok);
      expect(hints.edge, isFalse);
      expect(hints.shoulders, isTrue);
    }
    expect(liveHints(_frame(), HandsNeeded.one).hands, LiveHands.none);
    expect(
      liveHints(_frame(hands: [h, null]), HandsNeeded.two).hands,
      LiveHands.second,
    );
    expect(
      liveHints(_frame(hands: [h, h]), HandsNeeded.two).hands,
      LiveHands.ok,
    );
    expect(
      liveHints(_frame(hands: [h, null], handX: .01), HandsNeeded.one).edge,
      isTrue,
    );
    expect(
      liveHints(
        _frame(hands: [h, null], visibility: .2),
        HandsNeeded.one,
      ).shoulders,
      isFalse,
    );
  });

  for (final locale in ['vi', 'en']) {
    for (final oneHand in [true, false]) {
      testWidgets('X9 panel $locale oneHand=$oneHand', (tester) async {
        SharedPreferences.setMockInitialValues({});
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        final boundaryKey = GlobalKey();
        final source = FakeLandmarkSource();
        await tester.pumpWidget(
          MaterialApp(
            locale: Locale(locale),
            supportedLocales: const [Locale('vi'), Locale('en')],
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            home: Scaffold(
              body: RepaintBoundary(
                key: boundaryKey,
                child: SingleChildScrollView(
                  child: CameraPracticePanel(
                    topicId: 'topic',
                    word: {
                      '_id': 'entry',
                      'word': 'Xin chào',
                      'signTemplate': {
                        'status': 'READY',
                        'url': ref.url,
                        'version': '1',
                      },
                    },
                    service: _TemplateService(oneHand ? chao : both),
                    policy: policy,
                    source: source,
                    onReviewSample: () {},
                  ),
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        final l10n = AppLocalizations.of(
          tester.element(find.byType(CameraPracticePanel)),
        );
        final shots = Platform.environment['X9_SHOTS'];
        Future<void> shot(String name) async {
          if (shots == null) return;
          final boundary =
              boundaryKey.currentContext!.findRenderObject()!
                  as RenderRepaintBoundary;
          await tester.runAsync(() async {
            Directory(shots).createSync(recursive: true);
            final image = await boundary.toImage();
            final data = await image.toByteData(format: ui.ImageByteFormat.png);
            await File(
              '$shots/X9-flutter-$locale-${oneHand ? 'one' : 'two'}-$name.png',
            ).writeAsBytes(data!.buffer.asUint8List());
            image.dispose();
          });
        }

        // idle: the template is warmed up, so the guide already knows the hands
        final dynamic state = tester.state(find.byType(CameraPracticePanel));
        final c = state.c as CameraPracticeController;
        expect(c.handsNeeded, oneHand ? HandsNeeded.one : HandsNeeded.two);
        expect(
          find.byKey(const ValueKey('camera-framing-guide')),
          findsOneWidget,
        );
        expect(
          find.text(
            oneHand ? l10n.learnFramingOneHand : l10n.learnFramingTwoHands,
          ),
          findsOneWidget,
        );
        expect(
          find.text(
            oneHand ? l10n.learnFramingTwoHands : l10n.learnFramingOneHand,
          ),
          findsNothing,
        );
        await shot('1-idle-precheck');

        await tester.tap(find.byType(FilledButton).first);
        await tester.pumpAndSettle();
        expect(c.phase, CameraPracticePhase.ready);
        await tester.tap(find.byType(FilledButton).first);
        for (var s = 0; s < 3; s++) {
          await tester.pump(const Duration(seconds: 1));
        }
        expect(c.phase, CameraPracticePhase.recording);
        c.preview.value = _frame(hands: [_hand(), null]);
        await tester.pump();
        expect(find.byKey(const ValueKey('camera-live-chips')), findsOneWidget);
        expect(
          find.text(oneHand ? l10n.learnLiveHandOne : l10n.learnLiveHandSecond),
          findsOneWidget,
        );
        expect(find.text(l10n.learnLiveShouldersOk), findsOneWidget);
        await shot('2-recording-chips');
        c.preview.value = _frame();
        await tester.pump();
        expect(find.text(l10n.learnLiveHandNone), findsOneWidget);

        await tester.runAsync(() => c.cancel());
        c.phase = CameraPracticePhase.error;
        c.errorCode = 'camera_busy';
        c.notifyListeners();
        await tester.pumpAndSettle();
        expect(find.textContaining(l10n.learnRecoveryBusy1), findsOneWidget);
        await shot('3-busy');

        // result advice: a one-hand sign never gets the "both hands" copy
        c.errorCode = null;
        c.phase = CameraPracticePhase.result;
        c.reasons = ['HAND_COVERAGE'];
        c.reportAttempt = {
          'attemptId': 'x9',
          'outcome': 'FAIL',
          'score': 0,
          'quality': 0,
        };
        c.match = const MatchResult(
          distance: 1,
          score: .3,
          quality: MatchQuality(usable: true, fps: 20),
          reasons: ['HAND_COVERAGE'],
        );
        c.notifyListeners();
        await tester.pumpAndSettle();
        expect(
          find.textContaining(l10n.learnTipKeepSigningHandInView),
          oneHand ? findsWidgets : findsNothing,
        );
        expect(
          find.textContaining(l10n.learnTheHandsRequiredByTheSampleWere),
          oneHand ? findsNothing : findsWidgets,
        );
        await shot('4-result');
        await tester.pumpWidget(const SizedBox());
      });
    }
  }
}
