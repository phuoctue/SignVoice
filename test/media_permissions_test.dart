import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/features/recognition/live_camera_screen.dart';
import 'package:sign_voice/features/recognition/recognition_screens.dart';
import 'package:sign_voice/features/speech/speech_screens.dart';
import 'package:sign_voice/services/sign_ai/camera_types.dart';
import 'package:sign_voice/services/sign_ai/media_access_error.dart';
import 'package:sign_voice/services/sign_ai/speech_input.dart';

import 'toast_fixtures.dart';

class FakeCamera implements SignCamera {
  FakeCamera(this.initializeAction);
  final Future<void> Function() initializeAction;
  bool closed = false;
  @override
  bool get front => true;
  @override
  double get aspectRatio => 4 / 3;
  @override
  Future<void> initialize() => initializeAction();
  @override
  Widget preview() => const Text('Live camera preview');
  late void Function(CapturedFrame) _onFrame;
  void sendFrame() => _onFrame(CapturedFrame({'format': 'jpeg'}, []));

  @override
  Future<void> start(
    void Function(CapturedFrame) onFrame,
    bool Function() ready,
  ) async {
    _onFrame = onFrame;
  }
  @override
  Future<void> close() async {
    closed = true;
  }
}

class FakeSpeech extends SpeechInput {
  FakeSpeech({this.grant = false, this.denial = 'Microphone đang bị chặn'});
  final bool grant;
  final String denial;
  int requests = 0;
  @override
  bool busy = false;
  @override
  bool listening = false;
  @override
  bool permissionGranted = false;
  @override
  String text = '';
  @override
  String? error;
  @override
  Future<void> start() async {
    requests++;
    permissionGranted = grant;
    listening = grant;
    error = grant ? null : denial;
    notifyListeners();
  }

  @override
  Future<void> stop() async {
    listening = false;
    notifyListeners();
  }

  @override
  Future<void> cancel() async {
    listening = false;
    notifyListeners();
  }
}

void main() {
  testWidgets(
    'Android camera denial shows app settings and retries permission',
    (tester) async {
      var requests = 0;
      var settings = 0;
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        const MethodChannel('signvoice/speech'),
        (call) async {
          if (call.method == 'openAppSettings') settings++;
          return true;
        },
      );
      addTearDown(
        () => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
          const MethodChannel('signvoice/speech'),
          null,
        ),
      );
      await tester.pumpWidget(
        MaterialApp(
          home: LiveCameraScreen(
            cameraFactory: ({required front}) => FakeCamera(() async {
              requests++;
              throw mediaAccessError('NotAllowedError');
            }),
            ticketLoader: () async => 'unused',
          ),
        ),
      );
      await tester.tap(find.text('Cho phép camera'));
      await tester.pumpAndSettle();
      expect(
        find.textContaining('Cài đặt > Ứng dụng > SignVoice > Quyền > Camera'),
        findsWidgets,
      );
      expect(find.textContaining('Chrome'), findsNothing);
      await tester.ensureVisible(find.text('Mở Cài đặt'));
      await tester.tap(find.text('Mở Cài đặt'));
      await tester.pumpAndSettle();
      expect(settings, 1);
      await tester.ensureVisible(find.text('Thử lại'));
      await tester.tap(find.text('Thử lại'));
      await tester.pumpAndSettle();
      expect(requests, 2);
    },
    variant: const TargetPlatformVariant({TargetPlatform.android}),
  );

  testWidgets('iOS camera denial points to SignVoice settings', (tester) async {
    await tester.pumpWidget(MaterialApp(home: LiveCameraScreen(
      cameraFactory: ({required front}) => FakeCamera(() async {
        throw mediaAccessError('permission');
      }),
      ticketLoader: () async => 'unused',
    )));
    await tester.tap(find.text('Cho phép camera'));
    await tester.pumpAndSettle();
    expect(
      find.textContaining('Cài đặt > SignVoice > Camera'),
      findsWidgets,
    );
    expect(find.textContaining('Chrome'), findsNothing);
    expect(find.text('Mở Cài đặt'), findsOneWidget);
    expect(find.text('Thử lại'), findsOneWidget);
  }, variant: const TargetPlatformVariant({TargetPlatform.iOS}));
  setUp(() {
    SharedPreferences.setMockInitialValues({});
    clearSpeechToSignSessionCache();
  });
  testWidgets('manual text can reach signs without requesting microphone', (
    tester,
  ) async {
    final state = AppState()
      ..transcriptDirection = ConversationDirection.speechToText;
    addTearDown(state.dispose);
    final input = FakeSpeech();
    await tester.pumpWidget(
      AppScope(
        state: state,
        child: MaterialApp(
          home: PermissionScreen(camera: false, input: input),
        ),
      ),
    );
    await tester.enterText(
      find.byKey(const ValueKey('transcript-editor')),
      'Xin chào, tôi là An',
    );
    await tester.pumpAndSettle();
    expect(state.transcript, 'Xin chào, tôi là An');
    final save = find.byKey(const ValueKey('speech-save-history'));
    await tester.ensureVisible(save);
    await tester.tap(save);
    await tester.pumpAndSettle();
    expect(state.history.single.content, 'Xin chào, tôi là An');
    expect(state.history.single.label, 'Văn bản');
    expect(input.requests, 0);
    expect(state.microphoneAllowed, isFalse);
    await dismissTestToasts(tester);
  });
  testWidgets('denied Android microphone points to app settings', (
    tester,
  ) async {
    final input = FakeSpeech(
      denial: mediaAccessError('permission', device: 'microphone').message,
    );
    final state = AppState();
    addTearDown(state.dispose);
    await tester.pumpWidget(
      AppScope(
        state: state,
        child: MaterialApp(home: PermissionScreen(camera: false, input: input)),
      ),
    );
    await tester.tap(find.byKey(const ValueKey('speech-mic-toggle')));
    await tester.pumpAndSettle();
    expect(
      find.textContaining('Thông tin ứng dụng → Quyền → Microphone'),
      findsOneWidget,
    );
    expect(find.textContaining('Chrome'), findsNothing);
  }, variant: const TargetPlatformVariant({TargetPlatform.android}));
  testWidgets(
    'cached grants do not bypass the consent page; leaving opens no device',
    (tester) async {
      final state = AppState()..cameraAllowed = true;
      var requests = 0;
      await tester.pumpWidget(
        AppScope(
          state: state,
          child: MaterialApp(
            home: LiveCameraScreen(
              ticketLoader: () async => 'test-stream-ticket',
              cameraFactory: ({required front}) {
                requests++;
                return FakeCamera(() async {});
              },
            ),
            routes: {'S08': (_) => const Text('Home after defer')},
          ),
        ),
      );
      await tester.pump();
      expect(find.text('Cho phép sử dụng camera'), findsOneWidget);
      expect(requests, 0);
      await tester.tap(find.byTooltip('Quay lại'));
      await tester.pumpAndSettle();
      expect(find.text('Home after defer'), findsOneWidget);
      expect(requests, 0);
    },
  );
  testWidgets('direct microphone route requires consent despite cached grant', (
    tester,
  ) async {
    final input = FakeSpeech(grant: true)..permissionGranted = true;
    final state = AppState()..microphoneAllowed = true;
    await tester.pumpWidget(
      AppScope(
        state: state,
        child: MaterialApp(home: SpeechCaptureScreen(input: input)),
      ),
    );
    expect(find.text('Micro chưa bật'), findsOneWidget);
    expect(input.requests, 0);
    await tester.tap(find.byKey(const ValueKey('speech-mic-toggle')));
    await tester.pump();
    expect(input.requests, 1);
    expect(find.text('Đang nghe giọng nói…'), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
  });
  testWidgets(
    'camera permission is requested before AI; offline AI preserves preview',
    (tester) async {
      final order = <String>[];
      final state = AppState();
      final camera = FakeCamera(() async {
        order.add('camera permission');
      });
      await tester.pumpWidget(
        AppScope(
          state: state,
          child: MaterialApp(
            home: LiveCameraScreen(
              cameraFactory: ({required front}) => camera,
              ticketLoader: () async => 'test-ticket',
              channelFactory: (_) {
                order.add('AI connection');
                throw StateError('offline');
              },
            ),
          ),
        ),
      );
      await tester.pump();
      expect(order, isEmpty);
      await tester.tap(find.text('Cho phép camera'));
      await tester.pumpAndSettle();
      expect(order, ['camera permission', 'AI connection']);
      expect(state.cameraAllowed, isTrue);
      expect(camera.closed, isFalse);
      expect(find.text('Live camera preview'), findsOneWidget);
      expect(find.textContaining('Chưa kết nối AI'), findsOneWidget);
      expect(find.text('Không thấy tay'), findsNothing);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      expect(camera.closed, isTrue);
    },
  );

  testWidgets(
    'denied camera permission never attempts AI or claims recognition failure',
    (tester) async {
      var connections = 0;
      final camera = FakeCamera(() async {
        throw mediaAccessError('NotAllowedError');
      });
      await tester.pumpWidget(
        MaterialApp(
          home: LiveCameraScreen(
            ticketLoader: () async => 'test-stream-ticket',
            cameraFactory: ({required front}) => camera,
            channelFactory: (_) {
              connections++;
              throw StateError('unexpected');
            },
          ),
        ),
      );
      await tester.pump();
      await tester.tap(find.text('Cho phép camera'));
      await tester.pumpAndSettle();
      expect(connections, 0);
      expect(find.text('Hướng dẫn cấp quyền'), findsOneWidget);
      expect(find.text('Chưa mở được camera'), findsOneWidget);
      expect(find.text('Chưa nhận diện rõ'), findsNothing);
      expect(camera.closed, isTrue);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
    },
  );

  testWidgets(
    'microphone grant screen requests engine permission and preserves denial',
    (tester) async {
      final input = FakeSpeech(), state = AppState();
      await tester.pumpWidget(
        AppScope(
          state: state,
          child: MaterialApp(
            home: PermissionScreen(camera: false, input: input),
          ),
        ),
      );
      expect(input.requests, 0);
      expect(state.microphoneAllowed, isFalse);
      await tester.tap(find.byKey(const ValueKey('speech-mic-toggle')));
      await tester.pumpAndSettle();
      expect(input.requests, 1);
      expect(state.microphoneAllowed, isFalse);
      expect(find.text('Microphone đang bị chặn'), findsOneWidget);
      expect(find.textContaining('mô phỏng quyền'), findsNothing);
    },
  );

  testWidgets(
    'speech capture shows real engine text and never inserts the old demo sentence',
    (tester) async {
      final input = FakeSpeech(grant: true), state = AppState();
      await tester.pumpWidget(
        AppScope(
          state: state,
          child: MaterialApp(home: SpeechCaptureScreen(input: input)),
        ),
      );
      expect(input.requests, 0);
      expect(state.transcript, isEmpty);
      await tester.tap(find.byKey(const ValueKey('speech-mic-toggle')));
      await tester.pump(const Duration(milliseconds: 200));
      expect(input.requests, 1);
      expect(state.microphoneAllowed, isTrue);
      input.text = 'Tôi muốn uống nước';
      await input.stop();
      await tester.pumpAndSettle();
      expect(find.text('Đã nhận bản chép lời'), findsOneWidget);
      expect(find.text('Nói lại'), findsOneWidget);
      expect(find.text(input.text), findsOneWidget);
      expect(find.textContaining('Xin chào, tôi có thể giúp gì'), findsNothing);
      expect(state.transcript, 'Tôi muốn uống nước');
      final save = find.byKey(const ValueKey('speech-save-history'));
      await tester.ensureVisible(save);
      await tester.tap(save);
      await tester.pumpAndSettle();
      expect(state.history.single.label, 'Giọng nói → Ký hiệu');
      await dismissTestToasts(tester);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
    },
  );

  test(
    'permission errors distinguish blocked, insecure context and busy device',
    () {
      expect(
        mediaAccessError('NotAllowedError').message,
        contains('Quyền camera'),
      );
      expect(mediaAccessError('insecure').message, contains('HTTPS'));
      expect(
        mediaAccessError('NotReadableError').message,
        contains('ứng dụng khác'),
      );
      expect(
        mediaAccessError('NotFoundError', device: 'microphone').message,
        contains('Không tìm thấy microphone'),
      );
    },
  );
}
