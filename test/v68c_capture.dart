import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/offline_topic_screen.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/learning/offline_topic_download.dart';
import 'package:sign_voice/services/learning/offline_topic_store.dart';

// Explicit visual utility, excluded from automatic *_test.dart discovery.
void main() {
  testWidgets('capture offline UI at an Android viewport', (tester) async {
    tester.view.physicalSize = const Size(412, 915);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final store = (await tester.runAsync(() async {
      final root = await Directory.systemTemp.createTemp('sv-v68c-capture-');
      final font = FontLoader('V68C')
        ..addFont(
          Future.value(
            ByteData.sublistView(
              await File('C:/Windows/Fonts/segoeui.ttf').readAsBytes(),
            ),
          ),
        );
      await font.load();
      final icons = FontLoader('MaterialIcons')
        ..addFont(rootBundle.load('fonts/MaterialIcons-Regular.otf'));
      await icons.load();
      final store = OfflineTopicStore(directory: root);
      await store.initialize();
      await store.saveTopic(
        'fixture',
        'topic',
        {'name': 'Giao tiếp hằng ngày'},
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
          'scorerVersion': 'fixture',
          'bypassReasons': [],
        },
      );
      return store;
    }))!;
    final key = GlobalKey();
    final download = OfflineTopicDownload(store: store);
    Future<void> show(Widget screen) async {
      await tester.pumpWidget(
        RepaintBoundary(
          key: key,
          child: MaterialApp(
            debugShowCheckedModeBanner: false,
            theme: ThemeData(
              useMaterial3: true,
              fontFamily: 'V68C',
              colorSchemeSeed: const Color(0xff087f6e),
            ),
            home: screen,
          ),
        ),
      );
      await tester.runAsync(
        () async => Future<void>.delayed(const Duration(milliseconds: 100)),
      );
      await tester.pump();
    }

    Future<void> capture(String name) async {
      await tester.runAsync(() async {
        final boundary =
            key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
        final image = await boundary.toImage(pixelRatio: 2);
        final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
        final target = File('E:/WorkSpace/SignVoice/Image/V68C-$name.png');
        await target.parent.create(recursive: true);
        await target.writeAsBytes(bytes!.buffer.asUint8List(), flush: true);
        image.dispose();
      });
    }

    await show(
      OfflineLibraryScreen(
        owner: 'fixture',
        service: LearningService(),
        store: store,
        download: download,
      ),
    );
    await capture('library-fixture');
    await tester.pumpWidget(const SizedBox());
    download.busy = true;
    download.completed = 5;
    download.total = 12;
    download.received = 9 * 1024 * 1024;
    await show(
      OfflineLibraryScreen(
        owner: 'fixture',
        service: LearningService(),
        store: store,
        download: download,
        topicId: 'topic',
        wordCount: 12,
      ),
    );
    await capture('progress-fixture');
    await tester.pumpWidget(const SizedBox());
    final topic = await tester.runAsync(() => store.topic('fixture', 'topic'));
    await show(
      OfflineLessonScreen(
        owner: 'fixture',
        topic: topic!,
        store: store,
        service: LearningService(),
      ),
    );
    await capture('lesson-fixture');
    await tester.pumpWidget(const SizedBox());
    await tester.runAsync(() => store.directory.delete(recursive: true));
    expect(tester.takeException(), isNull);
  });
}
