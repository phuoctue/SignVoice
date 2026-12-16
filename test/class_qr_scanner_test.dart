import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:sign_voice/features/classrooms/class_qr_scanner.dart';
import 'package:sign_voice/l10n/l10n.dart';

void main() {
  for (final failure in ['delayed stop with Back', 'failed stop']) {
    testWidgets('QR preserves My Classes after $failure', (tester) async {
      final messenger =
          TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      const methods = MethodChannel(
        'dev.steenbakker.mobile_scanner/scanner/method',
      );
      const events = MethodChannel(
        'dev.steenbakker.mobile_scanner/scanner/event',
      );
      const orientation = MethodChannel(
        'dev.steenbakker.mobile_scanner/scanner/deviceOrientation',
      );
      final stopping = Completer<void>();
      var stopCalls = 0;
      var detecting = false;
      messenger.setMockMethodCallHandler(methods, (call) async {
        switch (call.method) {
          case 'state':
            return 1;
          case 'start':
            return {
              'textureId': 1,
              'cameraDirection': 0,
              'numberOfCameras': 1,
              'currentTorchState': 0,
              'handlesCropAndRotation': true,
              'naturalDeviceOrientation': 'PORTRAIT_UP',
              'sensorOrientation': 90,
              'size': {'width': 640.0, 'height': 480.0},
            };
          case 'stop':
            if (!detecting) return null;
            stopCalls++;
            if (failure == 'failed stop') {
              throw PlatformException(code: 'camera_stop_failed');
            }
            await stopping.future;
            return null;
          default:
            return null;
        }
      });
      messenger.setMockMethodCallHandler(events, (_) async => null);
      messenger.setMockMethodCallHandler(orientation, (_) async => null);
      addTearDown(() {
        for (final channel in [methods, events, orientation]) {
          messenger.setMockMethodCallHandler(channel, null);
        }
      });
      final navigator = GlobalKey<NavigatorState>();
      String? result;
      await tester.pumpWidget(
        MaterialApp(
          navigatorKey: navigator,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: const Scaffold(body: Text('home')),
        ),
      );
      unawaited(
        navigator.currentState!.push<int>(
          MaterialPageRoute(
            builder: (_) => const Scaffold(body: Text('My Classes')),
          ),
        ),
      );
      await tester.pumpAndSettle();
      unawaited(
        navigator.currentState!
            .push<String>(
              MaterialPageRoute(builder: (_) => const ClassQrScanner()),
            )
            .then((value) => result = value),
      );
      await tester.pumpAndSettle();
      final scanner = tester.widget<MobileScanner>(find.byType(MobileScanner));
      expect(scanner.controller!.value.isRunning, isTrue);
      detecting = true;
      scanner.onDetect!(
        const BarcodeCapture(barcodes: [Barcode(rawValue: 'ABCD-2345')]),
      );
      await tester.pump();
      expect(stopCalls, 1);
      if (failure == 'delayed stop with Back') {
        navigator.currentState!.pop();
        await tester.pump();
        // A late camera event can arrive while the scanner is still mounted.
        scanner.onDetect!(
          const BarcodeCapture(barcodes: [Barcode(rawValue: 'ABCD-2345')]),
        );
        stopping.complete();
      }
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.text('My Classes'), findsOneWidget);
      expect(find.byType(MobileScanner), findsNothing);
      expect(result, failure == 'failed stop' ? 'ABCD-2345' : isNull);
      expect(navigator.currentState!.canPop(), isTrue);
      await tester.pumpWidget(const SizedBox.shrink());
    });
  }
}
