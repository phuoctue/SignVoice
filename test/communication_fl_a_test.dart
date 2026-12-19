import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:web_socket_channel/web_socket_channel.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/core/theme.dart';
import 'package:sign_voice/features/home/communication_hub.dart';
import 'package:sign_voice/features/recognition/live_camera_screen.dart';
import 'package:sign_voice/features/speech/sign_sequence_panel.dart';
import 'package:sign_voice/features/speech/speech_screens.dart';

import 'media_permissions_test.dart' show FakeCamera, FakeSpeech;

class _FakeChannel implements WebSocketChannel {
  final incoming = StreamController<dynamic>(onCancel: () async {});
  final sent = <Map<String, dynamic>>[];
  late final _FakeSink _sink = _FakeSink(this);

  @override
  WebSocketSink get sink => _sink;
  @override
  Stream<dynamic> get stream => incoming.stream;
  @override
  Future<void> get ready async {}
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _FakeSink implements WebSocketSink {
  _FakeSink(this.channel);
  final _FakeChannel channel;

  @override
  void add(dynamic value) {
    if (value is! String) return;
    final map = jsonDecode(value) as Map<String, dynamic>;
    channel.sent.add(map);
    if (map.containsKey('mode')) {
      scheduleMicrotask(
        () => channel.incoming.add(
          jsonEncode({'type': 'ready', 'stream_protocol': 2}),
        ),
      );
    }
  }

  @override
  Future<void> close([int? closeCode, String? closeReason]) async {
    unawaited(channel.incoming.close());
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
    clearSpeechToSignSessionCache();
  });

  group('shortSourceLabel', () {
    test('shortens QIPEDC, namwu/ViSignLanguage and KhangCN/Video_VSL', () {
      expect(
        shortSourceLabel(
          'Nguồn: QIPEDC (https://example.org/qipedc); giấy phép CC-BY; sha256: ${'a' * 64}',
        ),
        'Nguồn: QIPEDC',
      );
      expect(
        shortSourceLabel(
          'Từ điển trong dataset do người vận hành cung cấp; video bỏ âm thanh; chuyển h.264',
        ),
        'Nguồn: QIPEDC',
      );
      expect(
        shortSourceLabel(
          'Nguồn: namwu/ViSignLanguage-main (https://github.com/namwu/ViSignLanguage); giấy phép MIT',
        ),
        'Nguồn: namwu/ViSignLanguage',
      );
      expect(
        shortSourceLabel(
          'Nguồn: KhangCN/Video_VSL; 5 ảnh theo thứ tự; sha256: ${'b' * 64}',
        ),
        'Nguồn: KhangCN/Video_VSL',
      );
      expect(shortSourceLabel(''), '');
      expect(shortSourceLabel(null), '');
    });
  });

  testWidgets(
    'camera: no inline guide box, "?" button opens guide dialog, compact controls and result visible without scroll',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final channels = <_FakeChannel>[];
      late FakeCamera camera;
      final state = AppState();
      addTearDown(state.dispose);

      Widget buildApp() => AppScope(
        state: state,
        child: MaterialApp(
          theme: makeTheme(dark: false, highContrast: false),
          home: LiveCameraScreen(
            ticketLoader: () async => 'ticket',
            cameraFactory: ({required front}) => camera = FakeCamera(() async {}),
            channelFactory: (_) {
              final ch = _FakeChannel();
              channels.add(ch);
              return ch;
            },
          ),
        ),
      );

      await tester.pumpWidget(buildApp());
      await tester.pumpAndSettle();

      // (3) Old inline first-time guide is removed; compact '?' guide trigger opens full 7-section dialog.
      expect(find.byKey(const ValueKey('camera-first-guide')), findsNothing);
      expect(find.byKey(const ValueKey('camera-guide-dismiss')), findsNothing);
      expect(find.text('Hướng dẫn và cài đặt nhận diện'), findsNothing);
      expect(find.text('Tìm hiểu thêm'), findsNothing);
      expect(find.byKey(const ValueKey('camera-guide-trigger')), findsOneWidget);

      await tester.tap(find.byKey(const ValueKey('camera-guide-trigger')));
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('sign-guide-dialog')), findsOneWidget);
      expect(
        find.byKey(const ValueKey('sign-recognition-guide-content')),
        findsOneWidget,
      );
      expect(
        find.textContaining('điểm bàn tay'),
        findsOneWidget,
      );
      await tester.tap(find.byKey(const ValueKey('sign-guide-done')));
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('sign-guide-dialog')), findsNothing);

      // Start camera.
      await tester.tap(find.text('Cho phép camera'));
      await tester.pumpAndSettle();

      // (1) Retry & Stop camera on ONE row.
      final retryCenter = tester.getCenter(find.text('Thử lại'));
      final stopCenter = tester.getCenter(find.text('Dừng camera'));
      expect((retryCenter.dy - stopCenter.dy).abs(), lessThan(4));

      // Send a recognized sign.
      await tester.pump(const Duration(seconds: 3));
      camera.sendFrame();
      channels.last.incoming.add(
        jsonEncode({
          'type': 'result',
          'hands': 1,
          'confirmed': 'xin chào',
          'status': 'confirmed',
          'events': [],
          'landmarks': [],
        }),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 3200));
      await tester.pumpAndSettle();

      // (1) "Kết quả & Tạo câu" + recognized label + "Thêm vào câu" immediately visible without scroll.
      expect(find.text('Kết quả & Tạo câu'), findsOneWidget);
      expect(find.text('xin chào'), findsOneWidget);
      final addBottom = tester
          .getBottomLeft(find.byKey(const ValueKey('camera-add-to-sentence')))
          .dy;
      expect(addBottom, lessThanOrEqualTo(844));
      // (9) No dictionary link in camera screen.
      expect(find.text('Từ điển'), findsNothing);
      expect(find.text('Mở từ điển'), findsNothing);

      // Adding the word keeps the camera open and restarts the countdown.
      await tester.tap(find.byKey(const ValueKey('camera-add-to-sentence')));
      await tester.pumpAndSettle();
      expect(state.sentence, ['xin chào']);
      expect(find.byType(LiveCameraScreen), findsOneWidget);
      expect(find.text('Dừng camera'), findsOneWidget);
      expect(channels, hasLength(2));
      expect(channels.first.incoming.isClosed, isTrue);
      expect(find.byKey(const ValueKey('camera-countdown')), findsOneWidget);

      expect(find.byKey(const ValueKey('camera-mode-trigger')), findsNothing);
      await tester.tap(find.byTooltip('Cài đặt nhận diện'));
      await tester.pumpAndSettle();
      expect(find.text('Tự đọc kết quả'), findsOneWidget);
      expect(find.text('Hiện phân tích OpenCV'), findsNothing);
      final letters = find.descendant(
        of: find.byKey(const ValueKey('camera-settings-mode')),
        matching: find.text('Chữ cái'),
      );
      await tester.ensureVisible(letters);
      await tester.pumpAndSettle();
      await tester.tap(letters);
      await tester.pumpAndSettle();
      await tester.ensureVisible(
        find.byKey(const ValueKey('camera-settings-save')),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('camera-settings-save')));
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 20)),
      );
      await tester.pumpAndSettle();
      expect(channels.last.sent.last['mode'], 'letters');

      // Continuous recognition receives the next sign on the active stream.
      await tester.pump(const Duration(seconds: 3));
      camera.sendFrame();
      channels.last.incoming.add(
        jsonEncode({
          'type': 'result',
          'hands': 1,
          'confirmed': 'a',
          'status': 'confirmed',
          'events': [],
          'landmarks': [],
        }),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 3200));
      await tester.pumpAndSettle();
      expect(find.text('a'), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey('camera-add-to-sentence')));
      await tester.pumpAndSettle();
      expect(state.sentence, ['xin chào', 'a']);

      // Re-mounting does NOT show first-time guide again.
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      await tester.pumpWidget(buildApp());
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('camera-first-guide')), findsNothing);
      expect(state.sentence, ['xin chào', 'a']);

      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
    },
  );

  testWidgets(
    'speech-to-sign: segmented tabs, top mic row, inline translate row, preserved state, short source & zoom lightbox',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final state = AppState();
      addTearDown(state.dispose);
      final speech = FakeSpeech(grant: true);
      var loaderCalls = 0;

      Future<Map<String, dynamic>> fakeLoader(String text) async {
        loaderCalls++;
        return {
          'segments': [
            {
              'type': 'sign',
              'text': 'Xin chào',
              'word': 'xin chào',
              'thumbnailUrl': 'https://example.org/2.jpg',
              'imageUrls': [
                'https://example.org/1.jpg',
                'https://example.org/2.jpg',
                'https://example.org/3.jpg',
                'https://example.org/4.jpg',
                'https://example.org/5.jpg',
              ],
              'attribution':
                  'Nguồn: KhangCN/Video_VSL (https://example.org/vsl); giấy phép MIT; sha256: ${'c' * 64}',
            },
          ],
        };
      }

      await tester.pumpWidget(
        AppScope(
          state: state,
          child: MaterialApp(
            theme: makeTheme(dark: false, highContrast: false),
            home: SpeechCaptureScreen(
              input: speech,
              sequenceLoader: fakeLoader,
            ),
            routes: {'S19': (_) => const TranscriptScreen(fullscreen: true)},
          ),
        ),
      );
      await tester.pumpAndSettle();

      // (6) Compact 2-button segmented mode switch.
      expect(find.text('Ký hiệu → Giọng nói'), findsOneWidget);
      expect(find.text('Giọng nói → Ký hiệu'), findsOneWidget);

      // (5) Removed privacy & edit hint lines.
      expect(
        find.textContaining('Âm thanh không được lưu hay gửi lên máy chủ'),
        findsNothing,
      );
      expect(
        find.textContaining('Bạn có thể chỉnh sửa trực tiếp bên dưới'),
        findsNothing,
      );

      // (4) Mic dock is at the top (below mode switch, above translate row).
      final modeBottom = tester
          .getBottomLeft(
            find.byKey(const ValueKey('communication-mode-switch')),
          )
          .dy;
      final micTop = tester
          .getTopLeft(find.byKey(const ValueKey('speech-mic-panel')))
          .dy;
      final inputTop = tester
          .getTopLeft(find.byKey(const ValueKey('communicate-translate-row')))
          .dy;
      expect(micTop, greaterThanOrEqualTo(modeBottom));
      expect(micTop, lessThan(inputTop));

      // Capture speech -> shows "Đã nhận bản chép lời" + "Nói lại" on ONE row.
      await tester.tap(find.byKey(const ValueKey('speech-mic-toggle')));
      await tester.pump();
      speech.text = 'Xin chào';
      await speech.stop();
      await tester.pumpAndSettle();
      expect(find.text('Đã nhận bản chép lời'), findsOneWidget);
      expect(find.text('Nói lại'), findsOneWidget);
      final titleY = tester.getCenter(find.text('Đã nhận bản chép lời')).dy;
      final retryBtnY = tester.getCenter(find.text('Nói lại')).dy;
      expect((titleY - retryBtnY).abs(), lessThan(8));

      // (7) Text input + Dịch on ONE row.
      final fieldY = tester
          .getCenter(find.byKey(const ValueKey('communicate-input')))
          .dy;
      final submitY = tester
          .getCenter(find.byKey(const ValueKey('communicate-submit')))
          .dy;
      expect((fieldY - submitY).abs(), lessThan(6));

      await tester.tap(find.byKey(const ValueKey('communicate-submit')));
      await tester.pumpAndSettle();
      expect(loaderCalls, 1);

      // (8) Short source label on single line, no SHA/URL/license.
      expect(find.text('Nguồn: KhangCN/Video_VSL'), findsOneWidget);
      expect(find.text('Nguồn và giấy phép'), findsNothing);
      expect(find.textContaining('sha256'), findsNothing);
      expect(find.textContaining('https://'), findsNothing);

      // (9) Tap step image 2 -> opens fullscreen lightbox with 2/5, Trước, Sau.
      final thumb2 = find.byKey(const ValueKey('sign-step-thumb-1'));
      await tester.ensureVisible(thumb2);
      await tester.tap(thumb2);
      await tester.pumpAndSettle();
      expect(find.byType(SignImageLightbox), findsOneWidget);
      expect(find.text('2/5'), findsOneWidget);
      expect(find.text('Trước'), findsOneWidget);
      expect(find.text('Sau'), findsOneWidget);

      await tester.tap(find.byKey(const ValueKey('lightbox-next')));
      await tester.pumpAndSettle();
      expect(find.text('3/5'), findsOneWidget);

      await tester.tap(find.byKey(const ValueKey('lightbox-prev')));
      await tester.pumpAndSettle();
      expect(find.text('2/5'), findsOneWidget);

      await tester.tap(find.byKey(const ValueKey('lightbox-close')));
      await tester.pumpAndSettle();
      expect(find.byType(SignImageLightbox), findsNothing);

      // Giữ: Push fullscreen transcript (S19) and pop back -> state & results preserved!
      final fsButton = find.byTooltip('Toàn màn hình');
      await tester.ensureVisible(fsButton);
      await tester.tap(fsButton);
      await tester.pumpAndSettle();
      expect(find.text('Quay lại'), findsOneWidget);
      await tester.tap(find.text('Quay lại'));
      await tester.pumpAndSettle();
      expect(loaderCalls, 1);
      expect(find.text('1. Xin chào'), findsOneWidget);
      expect(find.text('Nguồn: KhangCN/Video_VSL'), findsOneWidget);
    },
  );

  testWidgets(
    'dictionary SignReferenceImages (enableZoom=false) does not open lightbox',
    (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(
            body: SignReferenceImages(
              urls: ['https://example.org/1.jpg', 'https://example.org/2.jpg'],
              word: 'xin chào',
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('sign-image-zoom-0')), findsNothing);
      expect(find.byKey(const ValueKey('sign-step-thumb-0')), findsNothing);
      await tester.tap(find.byType(PageView));
      await tester.pumpAndSettle();
      expect(find.byType(SignImageLightbox), findsNothing);
    },
  );

  testWidgets(
    'no RenderFlex overflow at 360dp and 412dp in light/dark mode with TextScale 1.3',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);

      for (final size in [const Size(360, 780), const Size(412, 915)]) {
        for (final dark in [false, true]) {
          tester.view.physicalSize = size;
          final state = AppState()
            ..transcript = 'Xin chào cảm ơn'
            ..addWord('Xin chào');
          final speech = FakeSpeech(grant: true);

          for (final entry in <(String, Widget)>[
            (
              'LiveCameraScreen',
              LiveCameraScreen(
                ticketLoader: () async => 't',
                cameraFactory: ({required front}) => FakeCamera(() async {}),
                channelFactory: (_) => _FakeChannel(),
              ),
            ),
            (
              'SpeechCaptureScreen',
              SpeechCaptureScreen(
                input: speech,
                sequenceLoader: (_) async => {'segments': []},
              ),
            ),
            ('CommunicationHub', const CommunicationHub()),
          ]) {
            await tester.pumpWidget(
              AppScope(
                state: state,
                child: MaterialApp(
                  theme: makeTheme(dark: dark, highContrast: false),
                  builder: (context, child) => MediaQuery(
                    data: MediaQuery.of(context)
                        .copyWith(textScaler: const TextScaler.linear(1.3)),
                    child: child!,
                  ),
                  home: entry.$2,
                ),
              ),
            );
            await tester.pumpAndSettle();
            expect(
              tester.takeException(),
              isNull,
              reason: '${entry.$1} at $size dark=$dark textScale=1.3',
            );
            await tester.pumpWidget(const SizedBox.shrink());
            await tester.pump();
          }
          state.dispose();
        }
      }
    },
  );
}
