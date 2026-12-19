import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_practice_panel.dart';
import 'package:sign_voice/l10n/app_localizations.dart';

import 'controller_test.dart' show CameraService, policy, ref;

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const methods = MethodChannel('signvoice/practice-landmarks');
  const events = MethodChannel('signvoice/practice-landmarks/events');
  final messenger =
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    messenger.setMockMethodCallHandler(
      methods,
      (call) async =>
          call.method == 'start' ? {'ready': true, 'delegate': 'CPU'} : null,
    );
    messenger.setMockMethodCallHandler(events, (_) async => null);
  });
  tearDown(() {
    messenger.setMockMethodCallHandler(methods, null);
    messenger.setMockMethodCallHandler(events, null);
  });

  Future<AppLocalizations> open(WidgetTester tester, String language) async {
    tester.view.physicalSize = const Size(360, 780);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(
      MaterialApp(
        locale: Locale(language),
        supportedLocales: AppLocalizations.supportedLocales,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context)
              .copyWith(textScaler: const TextScaler.linear(2)),
          child: child!,
        ),
        home: Scaffold(
          body: SingleChildScrollView(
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
              service: CameraService(),
              policy: policy,
            ),
          ),
        ),
      ),
    );
    final l10n = AppLocalizations.of(
      tester.element(find.byType(CameraPracticePanel)),
    );
    final start = find.text(l10n.learnPractiseWithCamera);
    await tester.ensureVisible(start);
    await tester.tap(start);
    await tester.runAsync(() => Future<void>.delayed(Duration.zero));
    await tester.pumpAndSettle();
    expect(find.text(l10n.learnReady), findsOneWidget);
    return l10n;
  }

  Future<void> failNative(
    WidgetTester tester,
    Map<String, Object?>? diagnostic,
  ) async {
    await messenger.handlePlatformMessage(
      events.name,
      const StandardMethodCodec().encodeSuccessEnvelope({
        'type': 'unavailable',
        'code': 'detector_failed',
        'message': 'Bộ trích tay và tư thế gặp lỗi. Hãy thử mở camera lại.',
        'diagnostic': diagnostic,
      }),
      (_) {},
    );
    await tester.runAsync(() => Future<void>.delayed(Duration.zero));
    await tester.pumpAndSettle();
  }

  Map<String, Object?> details(String message) => {
    'exceptionClass': 'MediaPipeException',
    'message': message,
    'width': 640,
    'height': 480,
    'rotation': 90,
    'delegate': 'CPU',
    'pixels': [123, 456],
    'landmarks': 'must never be shown',
  };

  void nativeTest(String name, WidgetTesterCallback body) => testWidgets(
    name,
    body,
    variant: TargetPlatformVariant.only(TargetPlatform.android),
  );

  nativeTest('lesson mirrors the front texture and clears it on failure', (
    tester,
  ) async {
    messenger.setMockMethodCallHandler(methods, (call) async {
      if (call.method != 'start') return null;
      expect(call.arguments, {'front': true, 'preview': true});
      return {'ready': true, 'textureId': 42};
    });
    await open(tester, 'vi');
    final texture = find.byType(Texture);
    final paint = find.byWidgetPredicate(
      (widget) => widget is CustomPaint && widget.child is Texture,
    );
    for (final (stamp, aspect, x) in [(100, .75, .2), (200, 4 / 3, .4)]) {
      await messenger.handlePlatformMessage(
        events.name,
        const StandardMethodCodec().encodeSuccessEnvelope({
          'schema': 'signvoice-hands-pose-134-v1',
          'timestampMs': stamp,
          'aspect': aspect,
          'front': true,
          'mirrored': false,
          'hands': [null, null],
          'pose': List.generate(
            33,
            (i) => i == 11 ? [x, .3, 0, .8] : [.7, .5, 0, .8],
          ),
          'handConfidence': [null, null],
          'fps': 10,
          'processingMs': 60,
        }),
        (_) {},
      );
      await tester.pumpAndSettle();
      expect(tester.widget<Texture>(texture).textureId, 42);
      final size = tester.getSize(texture);
      expect(size.aspectRatio, closeTo(aspect, .001));
      final shoulder = Offset(x * size.width, .3 * size.height);
      expect(
        paint,
        paints
          ..line(p1: shoulder, p2: Offset(.7 * size.width, .5 * size.height)),
      );
      final overlay = tester.renderObject<RenderBox>(paint);
      final image = tester.renderObject<RenderBox>(texture);
      expect(overlay.localToGlobal(shoulder), image.localToGlobal(shoulder));
      expect(
        overlay.localToGlobal(shoulder).dx,
        greaterThan(tester.getCenter(texture).dx),
      );
    }
    await failNative(tester, null);
    expect(texture, findsNothing);
    await tester.pumpWidget(const SizedBox());
  });

  for (final language in ['vi', 'en']) {
    nativeTest(
      'native error is selectable, localized and cleared on retry ($language)',
      (tester) async {
        final l10n = await open(tester, language);
        await failNative(tester, details('GL_INVALID_ENUM'));
        final line = find.byKey(const ValueKey('camera-native-diagnostic'));
        expect(line, findsOneWidget);
        expect(
          tester.widget<SelectableText>(line).data,
          '${language == 'vi' ? 'Mã lỗi' : 'Error code'}: MediaPipeException: GL_INVALID_ENUM (640x480, 90°, CPU)',
        );
        final retry = find.text(l10n.learnRetryWithCamera);
        await tester.ensureVisible(retry);
        await tester.tap(retry);
        await tester.runAsync(() => Future<void>.delayed(Duration.zero));
        await tester.pumpAndSettle();
        expect(line, findsNothing);
        expect(tester.takeException(), isNull);
        await tester.pumpWidget(const SizedBox());
        await tester.pump();
      },
    );
  }

  nativeTest(
    'diagnostic removes sensitive text and never includes pixel or landmark payloads',
    (tester) async {
      await open(tester, 'vi');
      await failNative(
        tester,
        details(
          'user@example.com /data/private/owner https://private.test?token=secret '
          'Bearer private-token phone=0987654321\n${'x' * 150}',
        ),
      );
      final line = tester
          .widget<SelectableText>(
            find.byKey(const ValueKey('camera-native-diagnostic')),
          )
          .data!;
      for (final sensitive in [
        'user@',
        '/data',
        'private',
        '0987654321',
        '\n',
        'landmarks',
        '123',
      ]) {
        expect(line, isNot(contains(sensitive)));
      }
      final message = line
          .split('MediaPipeException: ')
          .last
          .split(' (640x480')
          .first;
      expect(message.length, lessThanOrEqualTo(120));
      await tester.pumpWidget(const SizedBox());
      await tester.pump();
    },
  );

  nativeTest('unknown native messages use fixed bounded vocabulary', (
    tester,
  ) async {
    await open(tester, 'vi');
    await failNative(tester, details('x' * 150));
    final line = tester
        .widget<SelectableText>(
          find.byKey(const ValueKey('camera-native-diagnostic')),
        )
        .data!;
    expect(
      line,
      'Mã lỗi: MediaPipeException: Detector failure (640x480, 90°, CPU)',
    );
    await tester.pumpWidget(const SizedBox());
    await tester.pump();
  });

  nativeTest(
    'old native errors without diagnostic details keep the normal error panel',
    (tester) async {
      await open(tester, 'vi');
      await failNative(tester, null);
      expect(find.byKey(const ValueKey('camera-alert-panel')), findsOneWidget);
      expect(
        find.byKey(const ValueKey('camera-native-diagnostic')),
        findsNothing,
      );
      await tester.pumpWidget(const SizedBox());
      await tester.pump();
    },
  );
}
