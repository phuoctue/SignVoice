import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/features/recognition/live_camera_screen.dart';
import 'package:sign_voice/l10n/app_localizations.dart';
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/services/sign_ai/camera_types.dart';

class _Camera implements SignCamera {
  @override
  bool get front => true;
  @override
  double get aspectRatio => 4 / 3;
  @override
  Future<void> initialize() async {}
  @override
  Widget preview() => const Text('Preview');
  @override
  Future<void> start(
    void Function(CapturedFrame) onFrame,
    bool Function() ready,
  ) async {}
  @override
  Future<void> close() async {}
}

void main() {
  for (final language in ['vi', 'en']) {
    testWidgets(
      'AI unavailable preserves preview and localized cause ($language)',
      (tester) async {
        tester.view.physicalSize = const Size(360, 780);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        SharedPreferences.setMockInitialValues({});
        var sockets = 0;
        await tester.pumpWidget(
          MaterialApp(
            locale: Locale(language),
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(context)
                  .copyWith(textScaler: const TextScaler.linear(2)),
              child: child!,
            ),
            home: LiveCameraScreen(
              cameraFactory: ({required front}) => _Camera(),
              ticketLoader: () async => throw ApiException(
                message: 'AI service unavailable',
                code: 'AI_UNAVAILABLE',
                statusCode: 503,
              ),
              channelFactory: (_) {
                sockets++;
                throw StateError('Unavailable service must not open a socket');
              },
            ),
          ),
        );
        final l10n = AppLocalizations.of(
          tester.element(find.byType(LiveCameraScreen)),
        );
        await tester.ensureVisible(find.text(l10n.restAllowCameraButton));
        await tester.tap(find.text(l10n.restAllowCameraButton));
        await tester.pumpAndSettle();
        expect(find.text('Preview'), findsOneWidget);
        expect(find.text(l10n.aiServiceUnavailable), findsOneWidget);
        expect(find.textContaining('Không có kết nối mạng'), findsNothing);
        expect(sockets, 0);
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump();
      },
    );
  }
}
