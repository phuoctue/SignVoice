import 'dart:async';

import 'package:shared_preferences/shared_preferences.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:sign_voice/services/api/api_config.dart';

import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/offline_topic_screen.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/learning/offline_topic_download.dart';
import 'package:sign_voice/services/learning/offline_topic_store.dart';

void main() {
  late Directory root;
  late _ObservedStore store;
  setUp(() async {
    SharedPreferences.setMockInitialValues({'user_id': 'owner'});
    FlutterSecureStorage.setMockInitialValues({
      ApiConfig.accessTokenKey: 'synthetic',
      ApiConfig.refreshTokenKey: 'synthetic',
    });
    root = await Directory.systemTemp.createTemp('sv-offline-ui-');
    store = _ObservedStore(directory: root);
    await store.initialize();
    await store.saveTopic(
      offlineOwner('owner'),
      'topic',
      {'name': 'Giao tiếp'},
      [
        {
          '_id': 'a' * 24,
          'word': 'Xin chào',
          'definition': 'Lời chào khi gặp nhau.',
        },
      ],
      [],
      policy: {
        'enabled': false,
        'requiredForProgress': false,
        'thresholds': {'score': .5, 'quality': .8},
        'scorerVersion': 'v1',
        'bypassReasons': [],
      },
    );
  });
  tearDown(() async {
    store.releaseEnqueue();
    await store.enqueued;
    store.dispose();
    await root.delete(recursive: true);
  });
  testWidgets('storage controls remain usable at small width and large text', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(375, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(
      MaterialApp(
        home: MediaQuery(
          data: const MediaQueryData(textScaler: TextScaler.linear(2)),
          child: OfflineLibraryScreen(
            owner: offlineOwner('owner'),
            service: LearningService(),
            store: store,
            download: OfflineTopicDownload(store: store),
            topicId: 'topic',
            wordCount: 12,
          ),
        ),
      ),
    );
    await tester.runAsync(() => store.initialize());
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(find.byType(SwitchListTile), 240);
    expect(find.text('Chỉ tải qua Wi-Fi'), findsOneWidget);
    expect(find.byType(SwitchListTile), findsOneWidget);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox());
  });
  testWidgets(
    'offline lesson reveals meaning and durably queues one practice result',
    (tester) async {
      final topic = (await tester.runAsync(
        () => store.topic(offlineOwner('owner'), 'topic'),
      ))!;
      await tester.pumpWidget(
        MaterialApp(
          home: OfflineLessonScreen(
            owner: offlineOwner('owner'),
            topic: topic,
            store: store,
            service: LearningService(),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(
        find.textContaining('Ôn tập tính điểm sau khi có mạng'),
        findsOneWidget,
      );
      await tester.tap(find.text('Luyện / Ôn'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Hiện nghĩa để tự kiểm tra'));
      await tester.tap(find.text('Hiện nghĩa để tự kiểm tra'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Đã nhớ'));
      store.holdEnqueue = true;
      await tester.runAsync(() async {
        await tester.tap(find.text('Đã nhớ'));
        await store.enqueueStarted.future;
      });
      await tester.pump();
      expect(store.pending(offlineOwner('owner')), isEmpty);
      expect(
        tester
            .widget<FilledButton>(find.widgetWithText(FilledButton, 'Đã nhớ'))
            .onPressed,
        isNull,
      );
      await tester.runAsync(() async {
        store.releaseEnqueue();
        await store.enqueued;
      });
      await tester.pumpAndSettle();
      expect(store.pending(offlineOwner('owner')), hasLength(1));
      final body = store.pending(offlineOwner('owner')).single['body'] as Map;
      expect(body['practiceId'], matches(RegExp(r'^[a-f0-9]{32}$')));
      expect((body['results'] as List).single['entryId'], 'a' * 24);
      await tester.runAsync(
        () => store.sync(offlineOwner('owner'), (_, body) async {
          expect(body['practiceId'], isNotEmpty);
        }),
      );
      await tester.pumpWidget(const SizedBox());
      expect(tester.takeException(), isNull);
    },
  );
}

// Observe the real disk operations; widget pumps do not drain platform file I/O.
class _ObservedStore extends OfflineTopicStore {
  _ObservedStore({required super.directory});
  Future<void> enqueued = Future.value();
  bool holdEnqueue = false;
  final enqueueStarted = Completer<void>();
  final _release = Completer<void>();
  void releaseEnqueue() {
    if (!_release.isCompleted) _release.complete();
  }

  @override
  Future<void> enqueue(
    String owner,
    String id,
    String path,
    Map<String, dynamic> body,
  ) => enqueued = () async {
    enqueueStarted.complete();
    if (holdEnqueue) await _release.future;
    await super.enqueue(owner, id, path, body);
  }();
}
