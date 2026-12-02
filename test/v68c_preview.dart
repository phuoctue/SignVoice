import 'dart:io';

import 'package:flutter/material.dart';
import 'package:sign_voice/features/learning/offline_topic_screen.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/learning/offline_topic_download.dart';
import 'package:sign_voice/services/learning/offline_topic_store.dart';

/// Offline-only Android visual fixture. No authentication or backend requests.
Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final root = await Directory.systemTemp.createTemp('sv-v68c-preview-');
  final store = OfflineTopicStore(directory: root);
  await store.initialize();
  await store.saveTopic(
    'fixture',
    'fixture-topic',
    {'name': 'Giao tiếp hằng ngày'},
    [
      {
        '_id': 'a' * 24,
        'word': 'Xin chào',
        'definition': 'Lời chào khi gặp nhau.',
      },
      {'_id': 'b' * 24, 'word': 'Cảm ơn', 'definition': 'Bày tỏ sự biết ơn.'},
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
  store.setOffline(true);
  final download = OfflineTopicDownload(store: store);
  const variant = String.fromEnvironment(
    'V68C_PREVIEW',
    defaultValue: 'library',
  );
  if (variant == 'progress') {
    download.busy = true;
    download.total = 12;
    download.completed = 5;
    download.received = 9 * 1024 * 1024;
  }
  final topic = (await store.topic('fixture', 'fixture-topic'))!;
  runApp(
    MaterialApp(
      theme: ThemeData(
        useMaterial3: true,
        colorSchemeSeed: const Color(0xff087f6e),
      ),
      home: variant == 'lesson'
          ? OfflineLessonScreen(
              owner: 'fixture',
              topic: topic,
              store: store,
              service: LearningService(),
            )
          : OfflineLibraryScreen(
              owner: 'fixture',
              service: LearningService(),
              topicId: 'fixture-topic',
              wordCount: 12,
              store: store,
              download: download,
            ),
    ),
  );
}
