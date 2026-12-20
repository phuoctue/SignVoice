import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:web_socket_channel/web_socket_channel.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/features/recognition/live_camera_screen.dart';
import 'package:sign_voice/services/sign_ai/camera_types.dart';

import 'media_permissions_test.dart' show FakeCamera;
import 'sign_capture_flow_test.dart' show handPose;

class _Channel implements WebSocketChannel {
  _Channel({this.capabilities = const {}, this.keepOpen = false});
  final Map<String, bool> capabilities;
  final bool keepOpen;
  final events = StreamController<dynamic>(onCancel: () async {});
  final sent = <Map<String, dynamic>>[];
  final frames = <Map<String, dynamic>>[];
  late final _Sink _sink = _Sink(this);
  @override
  WebSocketSink get sink => _sink;
  @override
  Stream<dynamic> get stream => events.stream;
  @override
  Future<void> get ready async {}
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Sink implements WebSocketSink {
  _Sink(this.channel);
  final _Channel channel;
  @override
  void add(dynamic data) {
    if (data is Uint8List) {
      final length = ByteData.sublistView(data).getUint32(0, Endian.big);
      channel.frames.add(
        jsonDecode(utf8.decode(data.sublist(4, 4 + length)))
            as Map<String, dynamic>,
      );
      return;
    }
    channel.sent.add(jsonDecode(data as String) as Map<String, dynamic>);
    if (channel.sent.last.containsKey('mode')) {
      channel.events.add(
        jsonEncode({
          'type': 'ready',
          'stream_protocol': 2,
          'word_classes': 208,
          ...channel.capabilities,
        }),
      );
    }
  }

  @override
  Future<void> close([int? closeCode, String? closeReason]) async {
    if (!channel.keepOpen) unawaited(channel.events.close());
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _StreamingCamera extends FakeCamera {
  _StreamingCamera() : super(() async {});
  late void Function(CapturedFrame) emit;
  late bool Function() readyToSend;
  @override
  Future<void> start(
    void Function(CapturedFrame) onFrame,
    bool Function() ready,
  ) async {
    emit = onFrame;
    readyToSend = ready;
  }
}

class _SlowCloseCamera extends _StreamingCamera {
  final release = Completer<void>();

  @override
  Future<void> close() async {
    await release.future;
    await super.close();
  }
}

class _TrackedCamera extends _StreamingCamera implements LocalTrackingCamera {
  final observations = StreamController<LocalHandObservation>();
  @override
  Stream<LocalHandObservation> get localTracking => observations.stream;
  @override
  Future<void> close() async {
    await super.close();
    unawaited(observations.close());
  }
}

void main() {
  Future<(_TrackedCamera, List<_Channel>)> openWords(
    WidgetTester tester, {
    bool segmented = false,
  }) async {
    SharedPreferences.setMockInitialValues({
      'sign_camera_capture_ms.guest': 2000,
    });
    final camera = _TrackedCamera();
    final sockets = <_Channel>[];
    await tester.pumpWidget(
      MaterialApp(
        home: LiveCameraScreen(
          cameraFactory: ({required front}) => camera,
          channelFactory: (_) {
            final socket = _Channel(
              capabilities: {'segment_control': segmented},
              keepOpen: sockets.isEmpty,
            );
            sockets.add(socket);
            return socket;
          },
          ticketLoader: () async => 'ticket',
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('camera-allow-button')));
    await tester.pump();
    addTearDown(() => sockets.first.events.close());
    await tester.pump(const Duration(seconds: 2));
    return (camera, sockets);
  }

  for (final stamped in [false, true]) {
    testWidgets('legacy retry ignores old confirmation, stamped: $stamped', (
      tester,
    ) async {
      final (camera, sockets) = await openWords(tester);
      final old = sockets.single;
      camera.emit(CapturedFrame({'format': 'jpeg'}, [], timestampMs: 2050));
      await tester.pump(const Duration(milliseconds: 100));
      await tester.tap(find.text('Thử lại'));
      await tester.pump();
      await tester.pump(const Duration(seconds: 2));
      final frame = CapturedFrame({'format': 'jpeg'}, [], timestampMs: 4100);
      if (stamped) camera.emit(frame);
      old.events.add(
        jsonEncode({
          'type': 'result',
          'confirmed': 'cũ',
          if (stamped) 'timestamp_ms': 4100,
        }),
      );
      await tester.pump();
      if (!stamped) {
        sockets.last.events.add(
          jsonEncode({'type': 'result', 'confirmed': 'cũ'}),
        );
        await tester.pump();
        camera.emit(frame);
      }
      sockets.last.events.add(
        jsonEncode({
          'type': 'result',
          'timestamp_ms': 4100,
          'confirmed': 'mới',
        }),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 2200));
      expect(find.byKey(const ValueKey('camera-candidate-cũ')), findsNothing);
      expect(
        find.byKey(const ValueKey('camera-candidate-mới')),
        findsOneWidget,
      );
      expect(sockets, hasLength(2));
      expect(old.events.hasListener, isFalse);
      expect(sockets.last.frames.single['sequence'], 0);
      await tester.pumpWidget(const SizedBox());
    });
  }

  testWidgets('legacy blank retry starts with a clean server buffer', (
    tester,
  ) async {
    final (camera, sockets) = await openWords(tester);
    final old = sockets.single;
    for (var i = 0; i < 16; i++) {
      camera.emit(
        CapturedFrame({'format': 'jpeg'}, [], timestampMs: 2000 + i * 125),
      );
      old.events.add(jsonEncode({'type': 'frame_received', 'sequence': i}));
      await tester.pump(const Duration(milliseconds: 125));
    }
    expect(old.frames, hasLength(16));
    await tester.tap(find.text('Thử lại'));
    await tester.pump();
    await tester.pump(const Duration(seconds: 2));
    camera.emit(
      CapturedFrame({'format': 'jpeg'}, [Uint8List(1)], timestampMs: 6000),
    );
    expect(sockets.last.frames.single['timestamp_ms'], 6000);
    expect(sockets.last, isNot(same(old)));
    expect(camera.closed, isFalse);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('retry closes the active segment before the next start', (
    tester,
  ) async {
    final (_, sockets) = await openWords(tester, segmented: true);
    await tester.pump(const Duration(milliseconds: 100));
    await tester.tap(find.text('Thử lại'));
    await tester.pump(const Duration(seconds: 2));
    expect(sockets.single.sent.skip(1), [
      {'type': 'segment_start', 'segment_id': 1},
      {'type': 'segment_end', 'segment_id': 1},
      {'type': 'segment_start', 'segment_id': 2},
    ]);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('segment waits for its final beyond the legacy grace period', (
    tester,
  ) async {
    final (_, sockets) = await openWords(tester, segmented: true);
    await tester.pump(const Duration(seconds: 2));
    expect(sockets.single.sent.last, {'type': 'segment_end', 'segment_id': 1});
    await tester.pump(const Duration(milliseconds: 1600));
    expect(find.textContaining('Chưa nhận diện được'), findsNothing);
    sockets.single.events.add(
      jsonEncode({
        'type': 'segment_result',
        'segment_id': 1,
        'confirmed': 'con mèo',
      }),
    );
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('camera-candidate-con mèo')), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('missing segment final times out with a retry action', (
    tester,
  ) async {
    final (_, sockets) = await openWords(tester, segmented: true);
    await tester.pump(const Duration(seconds: 17));
    expect(find.textContaining('quá thời gian'), findsOneWidget);
    expect(find.text('Thử lại'), findsOneWidget);
    sockets.single.events.add(
      jsonEncode({
        'type': 'segment_result',
        'segment_id': 1,
        'confirmed': 'cũ',
      }),
    );
    await tester.pump();
    expect(find.byKey(const ValueKey('camera-candidate-cũ')), findsNothing);
    await tester.pumpWidget(const SizedBox());
  });

  CustomPainter painter(WidgetTester tester) => tester
      .widget<CustomPaint>(find.byKey(const ValueKey('sign-hand-landmarks')))
      .painter!;

  testWidgets('a delayed native preview cannot repaint the next capture', (
    tester,
  ) async {
    final (camera, _) = await openWords(tester, segmented: true);
    await tester.pump(const Duration(milliseconds: 100));
    await tester.tap(find.text('Thử lại'));
    final fresh = [handPose(1)];
    camera.observations.add(
      LocalHandObservation(fresh, 15, 0, timestampMs: 2100),
    );
    await tester.pump();
    expect((painter(tester) as dynamic).hands, fresh);
    await tester.pump(const Duration(seconds: 2));
    camera.observations.add(
      LocalHandObservation(
        [handPose(2)],
        15,
        2050,
        timestampMs: 2050,
        captureAgeMs: 2050,
      ),
    );
    await tester.pump();
    expect((painter(tester) as dynamic).hands, isEmpty);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('zero-hand idle and sampling keep the same painter', (
    tester,
  ) async {
    final (camera, sockets) = await openWords(tester);
    camera.emit(CapturedFrame({'format': 'jpeg'}, [], timestampMs: 2000));
    final initial = painter(tester);
    for (final status in ['idle', 'sampling', 'idle']) {
      sockets.single.events.add(
        jsonEncode({
          'type': 'result',
          'status': status,
          'hands': 0,
          'landmarks': [],
        }),
      );
      await tester.pump();
      await tester.pump();
      expect(painter(tester), same(initial));
    }
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('duration is saved per account, including half seconds', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({'sign_camera_capture_ms.B': 6500});
    final state = AppState()..bindAccount('A', asGuest: false);
    addTearDown(state.dispose);
    await tester.pumpWidget(
      MaterialApp(
        home: AppScope(state: state, child: const LiveCameraScreen()),
      ),
    );
    Future<Slider> settings() async {
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('camera-settings-trigger')));
      await tester.pumpAndSettle();
      return tester.widget<Slider>(
        find.byKey(const ValueKey('camera-capture-duration')),
      );
    }

    final slider = await settings();
    expect(
      [slider.min, slider.value, slider.max, slider.divisions],
      [2000, 3000, 6000, 8],
    );
    slider.onChanged!(2500);
    await tester.pump();
    final save = find.byKey(const ValueKey('camera-settings-save'));
    await tester.ensureVisible(save);
    await tester.pumpAndSettle();
    await tester.tap(save);
    await tester.pumpAndSettle();
    state.bindAccount('B', asGuest: false);
    expect((await settings()).value, 3000);
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    state.bindAccount('A', asGuest: false);
    expect((await settings()).value, 2500);
  });

  testWidgets(
    'segmented words use pixels, time the window and isolate retries',
    (tester) async {
      SharedPreferences.setMockInitialValues({
        'sign_camera_capture_ms.guest': 2500,
      });
      final camera = _TrackedCamera();
      final channel = _Channel();
      await tester.pumpWidget(
        MaterialApp(
          home: LiveCameraScreen(
            cameraFactory: ({required front}) => camera,
            channelFactory: (_) => channel,
            ticketLoader: () async => 'ticket',
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Cho phép camera'));
      await tester.pump();
      void receive(Map<String, dynamic> message) =>
          channel.events.add(jsonEncode(message));
      receive({
        'type': 'ready',
        'stream_protocol': 2,
        'segment_control': true,
        'live_word_observations': true,
      });
      await tester.pump();
      expect(find.text('2.5'), findsOneWidget);
      await tester.pump(const Duration(milliseconds: 500));
      expect(find.text('2'), findsOneWidget);
      await tester.pump(const Duration(seconds: 2));
      expect(channel.sent.last, {'type': 'segment_start', 'segment_id': 1});
      camera.observations.add(
        const LocalHandObservation(
          [],
          15,
          20,
          timestampMs: 2500,
          handObservation: {'timestamp_ms': 2500},
        ),
      );
      await tester.pump();
      expect(camera.readyToSend(), isTrue);
      camera.emit(
        CapturedFrame({'format': 'jpeg'}, [Uint8List(2)], timestampMs: 2500),
      );
      expect(channel.frames.single['segment_id'], 1);
      expect(channel.frames.single['mirrored'], isFalse);
      receive({'type': 'result', 'timestamp_ms': 2500, 'confirmed': 'old'});
      await tester.pump(const Duration(seconds: 1));
      final progress = find.byKey(const ValueKey('camera-capture-progress'));
      expect(
        tester.widget<LinearProgressIndicator>(progress).value,
        closeTo(.4, .001),
      );
      await tester.pump(const Duration(milliseconds: 1500));
      expect(channel.sent.last, {'type': 'segment_end', 'segment_id': 1});
      expect(progress, findsNothing);
      await tester.tap(find.text('Thử lại'));
      await tester.pump(const Duration(milliseconds: 5000));
      expect(channel.sent.last, {'type': 'segment_end', 'segment_id': 2});
      receive({'type': 'segment_result', 'segment_id': 1, 'confirmed': 'old'});
      await tester.pump();
      expect(find.byKey(const ValueKey('camera-candidate-old')), findsNothing);
      receive({'type': 'segment_result', 'segment_id': 2, 'confirmed': 'bạn'});
      await tester.pump();
      expect(
        find.byKey(const ValueKey('camera-candidate-bạn')),
        findsOneWidget,
      );
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );

  testWidgets('only observations captured after countdown reach AI', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({'sign_ai_mode': 'words'});
    final camera = _TrackedCamera();
    final sockets = <_Channel>[];
    _Channel connect() {
      final socket = _Channel(capabilities: {'live_word_observations': true});
      sockets.add(socket);
      return socket;
    }

    await tester.pumpWidget(
      MaterialApp(
        home: LiveCameraScreen(
          cameraFactory: ({required front}) => camera,
          channelFactory: (_) => connect(),
          ticketLoader: () async => 'ticket',
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Cho phép camera'));
    await tester.pump();
    var socket = sockets.single;
    final hand = handPose(1);
    Future<void> sample(int stamp) async {
      camera.observations.add(
        LocalHandObservation(
          [hand],
          5,
          200,
          captureSource: 'android_cpu',
          timestampMs: stamp,
          captureAgeMs: 200,
          handObservation: {
            'timestamp_ms': stamp,
            'landmarks': [
              [
                for (final point in hand) [...point, 0.0],
              ],
            ],
            'handedness': ['Right'],
          },
        ),
      );
      await tester.pump();
    }

    Iterable<dynamic> sent() => sockets
        .expand((s) => s.sent)
        .where((m) => m['type'] == 'hand_observation')
        .map((m) => m['observation']['timestamp_ms']);

    await tester.pump(const Duration(milliseconds: 2900));
    expect(socket.sent, hasLength(1));
    await tester.pump(const Duration(milliseconds: 200));
    await sample(2900);
    socket.events.add(
      jsonEncode({'type': 'observation_received', 'timestamp_ms': 2900}),
    );
    await tester.pump(const Duration(milliseconds: 300));
    await sample(3200);
    expect(sent(), [3200]);
    socket.events.add(
      jsonEncode({'type': 'result', 'timestamp_ms': 2900, 'confirmed': 'kẹo'}),
    );
    socket.events.add(
      jsonEncode({
        'type': 'result',
        'timestamp_ms': 3200,
        'candidates': [
          {'label': 'phở', 'score': .49},
        ],
      }),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 2750));
    expect(find.byKey(const ValueKey('camera-candidate-kẹo')), findsNothing);
    await tester.tap(find.byKey(const ValueKey('camera-candidate-phở')));
    await tester.pump();
    expect(socket.events.isClosed, isTrue);
    socket = sockets.last;
    await tester.pump(const Duration(milliseconds: 3100));
    await sample(9050);
    await tester.pump(const Duration(milliseconds: 100));
    await sample(9150);
    expect(sent(), [3200, 9150]);
    // The last in-window frame finishes during recognition. A frame
    // captured exactly at the end must not replace it or wait for its ACK.
    await tester.pump(const Duration(milliseconds: 2900));
    await sample(12050);
    await tester.pump(const Duration(milliseconds: 100));
    await sample(12150);
    socket.events.add(
      jsonEncode({'type': 'observation_received', 'timestamp_ms': 12050}),
    );
    await tester.pump();
    expect(sent(), [3200, 9150, 12050]);
    socket.events.add(
      jsonEncode({'type': 'result', 'timestamp_ms': 12150, 'confirmed': 'kẹo'}),
    );
    socket.events.add(
      jsonEncode({'type': 'result', 'timestamp_ms': 12050, 'confirmed': 'gạo'}),
    );
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('camera-candidate-gạo')), findsOneWidget);
    expect(find.byKey(const ValueKey('camera-candidate-kẹo')), findsNothing);
    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets('delayed capture cannot shorten a fresh 700ms choice', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({});
    final camera = _TrackedCamera();
    final socket = _Channel();
    await tester.pumpWidget(
      MaterialApp(
        home: LiveCameraScreen(
          cameraFactory: ({required front}) => camera,
          channelFactory: (_) => socket.events.isClosed ? _Channel() : socket,
          ticketLoader: () async => 'ticket',
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Cho phép camera'));
    await tester.pump();
    await tester.pump(const Duration(seconds: 3));
    camera.emit(CapturedFrame({'format': 'jpeg'}, [], timestampMs: 3000));
    socket.events.add(
      jsonEncode({
        'type': 'result',
        'timestamp_ms': 3000,
        'status': 'tracking',
        'confirmed': null,
        'score': null,
        'events': [],
        'hands': 1,
        'candidates': [
          {'label': 'phở', 'score': .49},
          {'label': 'kẹo', 'score': .4},
          {'label': 'gạo', 'score': .1},
        ],
      }),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 3150));
    final candidate = find.byKey(const ValueKey('camera-candidate-phở'));
    expect(candidate, findsOneWidget);

    var now = 6150;
    Future<void> sample(int captured, int received) async {
      await tester.pump(Duration(milliseconds: received - now));
      now = received;
      camera.observations.add(
        LocalHandObservation(
          [handPose(1)],
          3,
          30,
          timestampMs: captured,
          captureAgeMs: (received - captured).toDouble(),
        ),
      );
      await tester.pump();
      await tester.pump();
    }

    await sample(5900, 6200);
    expect(find.byType(CircularProgressIndicator), findsNothing);
    await sample(6270, 6300);
    await sample(6600, 6630);
    final word = find.widgetWithText(InputChip, 'phở');
    expect(word, findsNothing);
    expect(candidate, findsOneWidget);
    await sample(6969, 6999);
    expect(word, findsNothing);
    await sample(6970, 7000);
    expect(word, findsOneWidget);
    expect(candidate, findsNothing);
    expect(find.byKey(const ValueKey('camera-countdown')), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
  });

  for (final resumeEarly in [false, true]) {
    testWidgets(
      'second pause cancels a restart, resume before close: $resumeEarly',
      (tester) async {
        SharedPreferences.setMockInitialValues({});
        final first = _SlowCloseCamera();
        var opens = 0;
        await tester.pumpWidget(
          MaterialApp(
            home: LiveCameraScreen(
              cameraFactory: ({required front}) =>
                  ++opens == 1 ? first : _StreamingCamera(),
              channelFactory: (_) => _Channel(),
              ticketLoader: () async => 'ticket',
            ),
          ),
        );
        await tester.pumpAndSettle();
        await tester.tap(find.text('Cho phép camera'));
        await tester.pumpAndSettle();
        expect(opens, 1);
        Future<void> lifecycle(AppLifecycleState state) async {
          tester.binding.handleAppLifecycleStateChanged(state);
          await tester.pump();
        }

        await lifecycle(AppLifecycleState.paused);
        await lifecycle(AppLifecycleState.resumed);
        await lifecycle(AppLifecycleState.paused);
        if (resumeEarly) await lifecycle(AppLifecycleState.resumed);
        expect(opens, 1);
        first.release.complete();
        await tester.pump();
        expect(first.closed, isTrue);
        if (!resumeEarly) {
          expect(opens, 1);
          await lifecycle(AppLifecycleState.resumed);
        }
        await tester.pumpAndSettle();
        expect(opens, 2);
        expect(find.byKey(const ValueKey('camera-countdown')), findsOneWidget);
        await tester.pumpWidget(const SizedBox.shrink());
      },
    );
  }

  testWidgets('pause, capture, select with two fingers and repeat', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({});
    tester.view.physicalSize = const Size(360, 780);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final cameras = <_TrackedCamera>[];
    final facing = <bool>[];
    final sockets = <_Channel>[];
    await tester.pumpWidget(
      MaterialApp(
        home: LiveCameraScreen(
          cameraFactory: ({required front}) {
            facing.add(front);
            final camera = _TrackedCamera();
            cameras.add(camera);
            return camera;
          },
          channelFactory: (_) {
            final socket = _Channel();
            sockets.add(socket);
            return socket;
          },
          ticketLoader: () async => 'ticket',
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Cho phép camera'));
    await tester.pumpAndSettle();
    final preview = find.byKey(const ValueKey('camera-preview-box'));
    final counter = find.byKey(const ValueKey('camera-countdown'));
    String? count() => tester.widget<Text>(counter).data;
    expect(count(), '3');
    await tester.pump(const Duration(seconds: 1));
    expect(count(), '2');
    await tester.tap(preview);
    await tester.pumpAndSettle();
    expect(find.text('Đã tạm dừng — chạm để tiếp tục'), findsOneWidget);
    await tester.pump(const Duration(seconds: 40));
    expect(cameras.first.closed, isTrue);
    expect(sockets.first.events.isClosed, isTrue);
    expect(find.text('Đã tạm dừng — chạm để tiếp tục'), findsOneWidget);
    await tester.tap(preview);
    await tester.pumpAndSettle();
    expect(cameras, hasLength(2));
    expect(count(), '3');
    final camera = cameras.last;
    final socket = sockets.last;
    socket.events.add(
      jsonEncode({
        'type': 'ready',
        'stream_protocol': 2,
        'live_word_observations': true,
      }),
    );
    Future<void> sample(int stamp) async {
      camera.observations.add(
        LocalHandObservation(
          [handPose(2)],
          15,
          12,
          timestampMs: stamp,
          handObservation: {'timestamp_ms': stamp},
        ),
      );
      await tester.pump();
      await tester.pump();
    }

    await sample(0);
    expect(socket.sent, hasLength(1));
    await tester.pump(const Duration(seconds: 2));
    expect(count(), '1');
    await tester.pump(const Duration(seconds: 1));
    await sample(3100);
    expect(camera.readyToSend(), isFalse);
    expect(socket.sent.last['type'], 'hand_observation');
    socket.events.add(
      jsonEncode({
        'type': 'result',
        'timestamp_ms': 3100,
        'confirmed': null,
        'hands': 1,
        'candidates': [
          {'label': 'phở', 'score': .6},
          {'label': 'kẹo', 'score': .3},
          {'label': 'gạo', 'score': .1},
        ],
      }),
    );
    for (var ms = 3200; ms <= 4000; ms += 100) {
      await sample(ms);
    }
    // A slow host may have retried an unacknowledged capture observation.
    final captureMessages = socket.sent.length;
    expect(find.byKey(const ValueKey('camera-candidate-kẹo')), findsNothing);
    await tester.pump(const Duration(seconds: 3));
    await tester.pump(const Duration(milliseconds: 200));
    for (final n in ['1', '2', '3']) {
      expect(find.text(n), findsOneWidget);
    }
    expect(find.text('Chọn kết quả'), findsOneWidget);
    expect(
      tester.getRect(find.byKey(const ValueKey('camera-candidate-gạo'))).right,
      lessThanOrEqualTo(360),
    );
    expect(find.text('kẹo'), findsNothing);
    for (var ms = 6300; ms < 7000; ms += 100) {
      await sample(ms);
    }
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    await sample(7000);
    expect(count(), '3');
    expect(find.text('kẹo'), findsOneWidget);
    expect(socket.sent, hasLength(captureMessages));
    await tester.pump(const Duration(seconds: 8));
    expect(find.textContaining('Chưa nhận diện được'), findsOneWidget);
    await tester.tap(find.text('Thử lại'));
    await tester.pumpAndSettle();
    expect(count(), '3');
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    await tester.pumpAndSettle();
    expect(camera.closed, isTrue);
    // A paused app cannot paint the closed preview until frames resume.
    expect(socket.events.isClosed, isTrue);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pumpAndSettle();
    expect(cameras, hasLength(3));
    expect(facing, everyElement(isTrue));
    expect(count(), '3');
    expect(cameras.last.closed, isFalse);
    await tester.tap(find.text('Dừng camera'));
    await tester.pumpAndSettle();
    expect(cameras.last.closed, isTrue);
    expect(counter, findsNothing);
  });

  testWidgets(
    'word phase pacing keeps 15Hz with a 20Hz detector and immediate ACKs',
    (tester) async {
      SharedPreferences.setMockInitialValues({'sign_ai_mode': 'words'});
      final channel = _Channel();
      final camera = _TrackedCamera();
      await tester.pumpWidget(
        MaterialApp(
          home: LiveCameraScreen(
            ticketLoader: () async => 'test-stream-ticket',
            cameraFactory: ({required front}) => camera,
            channelFactory: (_) => channel,
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Cho phép camera'));
      await tester.pumpAndSettle();
      await tester.pump(const Duration(seconds: 3));

      channel.events.add(
        jsonEncode({
          'type': 'ready',
          'stream_protocol': 2,
          'live_word_observations': true,
        }),
      );
      await tester.pump();
      for (var stamp = 3000; stamp <= 4000; stamp += 50) {
        camera.observations.add(
          LocalHandObservation(
            [],
            20,
            10,
            handObservation: {
              'timestamp_ms': stamp,
              'landmarks': [],
              'handedness': [],
            },
          ),
        );
        await tester.pump();
        await tester.pump();
        final sent = channel.sent
            .where((m) => m['type'] == 'hand_observation')
            .toList();
        if (sent.isNotEmpty &&
            sent.last['observation']['timestamp_ms'] == stamp) {
          channel.events.add(
            jsonEncode({'type': 'observation_received', 'timestamp_ms': stamp}),
          );
          await tester.pump();
          await tester.pump();
        }
      }
      final sent = channel.sent
          .where((m) => m['type'] == 'hand_observation')
          .toList();
      expect(
        sent,
        hasLength(16),
      ); // 15 intervals in one second, including endpoints.
      expect(sent.last['observation']['timestamp_ms'], 4000);
      expect(channel.frames, isEmpty);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
    },
    skip: !const bool.fromEnvironment('CAMERA_PHASE_PACING'),
  );
  for (final mode in ['letters', 'words']) {
    testWidgets(
      '$mode XYZ sends without JPEG and waits for its own receipt ACK',
      (tester) async {
        SharedPreferences.setMockInitialValues({
          'sign_ai_mode': mode,
          'sign_ai_vision': false,
        });
        final channel = _Channel();
        final camera = _TrackedCamera();
        await tester.pumpWidget(
          MaterialApp(
            home: LiveCameraScreen(
              cameraFactory: ({required front}) => camera,
              channelFactory: (_) => channel,
              ticketLoader: () async => 'test-ticket',
            ),
          ),
        );
        await tester.pumpAndSettle();
        await tester.tap(find.text('Cho phép camera'));
        await tester.pumpAndSettle();
        await tester.pump(const Duration(seconds: 3));

        channel.events.add(
          jsonEncode({
            'type': 'ready',
            'stream_protocol': 2,
            'live_glyph_observations': true,
            'live_word_observations': true,
          }),
        );
        await tester.pump();
        await tester.pump();
        void measured(int stamp) => camera.observations.add(
          LocalHandObservation(
            [],
            15,
            20,
            handObservation: {
              'timestamp_ms': stamp,
              'landmarks': [],
              'handedness': [],
            },
          ),
        );
        measured(2900);
        measured(3000);
        await tester.pump();
        await tester.pump();
        expect(
          channel.sent.where((m) => m['type'] == 'hand_observation').length,
          1,
        );
        expect(channel.frames, isEmpty);
        await tester.pump(const Duration(milliseconds: 120));
        measured(3120);
        await tester.pump();
        await tester.pump();
        expect(
          channel.sent.where((m) => m['type'] == 'hand_observation').length,
          1,
        );
        channel.events.add(
          jsonEncode({'type': 'observation_received', 'timestamp_ms': 3000}),
        );
        await tester.pump();
        await tester.pump();
        expect(channel.sent.last['observation']['timestamp_ms'], 3120);
        measured(3140);
        await tester.pump();
        await tester.pump();
        expect(
          channel.sent.where((m) => m['type'] == 'hand_observation').length,
          2,
        );
        expect(channel.frames, isEmpty);
        measured(3190); // Replaces 3140 while waiting for receipt of 3120.
        await tester.pump();
        channel.events.add(
          jsonEncode({'type': 'observation_received', 'timestamp_ms': 3000}),
        );
        await tester.pump();
        expect(
          channel.sent.where((m) => m['type'] == 'hand_observation'),
          hasLength(2),
        );
        channel.events.add(
          jsonEncode({'type': 'observation_received', 'timestamp_ms': 3120}),
        );
        await tester.pump();
        await tester.pump();
        expect(channel.sent.last['observation']['timestamp_ms'], 3190);
        expect(
          channel.sent.where((m) => m['type'] == 'hand_observation'),
          hasLength(3),
        );
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump();
      },
    );
  }
  testWidgets('local tracking paints promptly but cannot confirm a word', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({
      'sign_ai_mode': 'words',
      'sign_ai_vision': false,
    });
    final channel = _Channel();
    final camera = _TrackedCamera();
    await tester.pumpWidget(
      MaterialApp(
        home: LiveCameraScreen(
          cameraFactory: ({required front}) => camera,
          channelFactory: (_) => channel,
          ticketLoader: () async => 'test-ticket',
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Cho phép camera'));
    await tester.pumpAndSettle();
    await tester.pump(const Duration(seconds: 3));

    final hands = [
      List.generate(21, (i) => [.2 + i * .001, .3 + i * .001]),
    ];
    camera.observations.add(
      const LocalHandObservation([], 0, 0, captureSource: 'initializing'),
    );
    await tester.pump();
    await tester.pump();
    expect(find.text('Đang khởi tạo bộ dò tay…'), findsOneWidget);
    await tester.pump(const Duration(milliseconds: 250));
    expect(find.text('Đang khởi tạo bộ dò tay…'), findsOneWidget);
    // Interim service measurements remain useful while local assets download.
    camera.emit(CapturedFrame({'format': 'jpeg'}, [], timestampMs: 3250));
    channel.events.add(
      jsonEncode({
        'type': 'result',
        'hands': 1,
        'status': 'tracking',
        'landmarks': hands,
        'events': [],
      }),
    );
    await tester.pump();
    await tester.pump();
    final interimPaint = tester.widget<CustomPaint>(
      find.byKey(const ValueKey('sign-hand-landmarks')),
    );
    expect((interimPaint.painter as dynamic).hands, hands);
    expect(find.text('Đang khởi tạo bộ dò tay…'), findsOneWidget);
    camera.observations.add(
      LocalHandObservation(hands, 30, 20, initializationMs: 1400),
    );
    await tester.pump();
    await tester.pump();
    final painted = tester.widget<CustomPaint>(
      find.byKey(const ValueKey('sign-hand-landmarks')),
    );
    expect((painted.painter as dynamic).hands, hands);
    final next = [handPose(1)];
    camera.observations.add(LocalHandObservation(next, 30, 20));
    await tester.pump();
    expect((painted.painter as dynamic).hands, next);
    expect(
      tester
          .widget<CustomPaint>(
            find.byKey(const ValueKey('sign-hand-landmarks')),
          )
          .painter,
      same(painted.painter),
    );
    expect(find.text('Đang khởi tạo bộ dò tay…'), findsNothing);
    expect(find.text('phở'), findsNothing);
    channel.events.add(
      jsonEncode({
        'type': 'result',
        'hands': 1,
        'confirmed': 'phở',
        'status': 'confirmed',
        'landmarks': [],
        'events': [],
      }),
    );
    await tester.pump();
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 3200));
    expect(find.text('phở'), findsOneWidget);
    // A delayed remote result cannot resurrect stale local joints.
    channel.events.add(
      jsonEncode({
        'type': 'result',
        'hands': 1,
        'status': 'tracking',
        'landmarks': hands,
        'events': [],
      }),
    );
    await tester.pump();
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    final stalePaint = tester.widget<CustomPaint>(
      find.byKey(const ValueKey('sign-hand-landmarks')),
    );
    expect((stalePaint.painter as dynamic).hands, isEmpty);

    channel.events.addError(StateError('connection lost'));
    await tester.pump();
    await tester.pump();
    expect(find.text('phở'), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
    expect(camera.closed, isTrue);
  });

  testWidgets('word stream waits for receipt ACK, not for LM or inference', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({
      'sign_ai_mode': 'words',
      'sign_ai_vision': false,
    });
    final channel = _Channel();
    final camera = _StreamingCamera();
    await tester.pumpWidget(
      MaterialApp(
        home: LiveCameraScreen(
          cameraFactory: ({required front}) => camera,
          channelFactory: (_) => channel,
          ticketLoader: () async => 'test-ticket',
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Cho phép camera'));
    await tester.pumpAndSettle();
    await tester.pump(const Duration(seconds: 3));

    expect(channel.sent.single['vision'], isFalse);
    final frame = CapturedFrame(
      {'format': 'jpeg', 'encode_ms': 5},
      [
        Uint8List.fromList([1, 2]),
      ],
      timestampMs: 3123,
    );
    camera.emit(
      CapturedFrame({'format': 'jpeg'}, frame.planes, timestampMs: 2900),
    );
    camera.emit(frame);
    camera.emit(frame);
    expect(channel.frames.length, 1);
    expect(channel.frames.single['timestamp_ms'], 3123);
    channel.events.add(jsonEncode({'type': 'frame_received', 'sequence': 0}));
    await tester.pump();
    // No inference result has arrived, but the next fresh frame can be sent.
    expect(camera.readyToSend(), isTrue);
    camera.emit(
      CapturedFrame({'format': 'jpeg'}, frame.planes, timestampMs: 3156),
    );
    expect(channel.frames.length, 2);
    channel.events.add(jsonEncode({'type': 'frame_received', 'sequence': 0}));
    await tester.pump();
    expect(camera.readyToSend(), isFalse); // An old ACK cannot release frame 1.
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
    expect(camera.closed, isTrue);
  });

  for (final mode in ['digits', 'letters', 'words', 'all']) {
    testWidgets(
      '$mode handshake applies the actual review policy and displays a result',
      (tester) async {
        SharedPreferences.setMockInitialValues({
          'sign_ai_mode': mode,
          'sign_ai_vision': true,
        });
        final channel = _Channel();
        final camera = _StreamingCamera();
        await tester.pumpWidget(
          MaterialApp(
            home: LiveCameraScreen(
              cameraFactory: ({required front}) => camera,
              channelFactory: (_) => channel,
              ticketLoader: () async => 'test-ticket',
            ),
          ),
        );
        await tester.pumpAndSettle();
        await tester.tap(find.text('Cho phép camera'));
        await tester.pumpAndSettle();
        await tester.pump(const Duration(seconds: 3));

        expect(channel.sent.single['mode'], mode);
        camera.emit(CapturedFrame({'format': 'jpeg'}, [], timestampMs: 3000));
        expect(channel.sent.single['vision'], isFalse);
        final label = mode == 'digits'
            ? '3'
            : mode != 'words'
            ? 'a'
            : 'phở';
        channel.events.add(
          jsonEncode({
            'type': 'result',
            'hands': 1,
            'confirmed': label,
            'status': 'confirmed',
            'vision_enabled': false,
            'events': [],
            'landmarks': [],
          }),
        );
        await tester.pumpAndSettle();
        await tester.pump(const Duration(milliseconds: 3200));
        expect(find.text(label), findsOneWidget);
        expect(find.text('Đang đối chiếu ký hiệu…'), findsNothing);
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump();
      },
    );
  }
}
