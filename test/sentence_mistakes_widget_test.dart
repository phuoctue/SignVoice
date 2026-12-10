import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:sign_voice/features/learning/learning_notebook_models.dart';
import 'package:sign_voice/features/learning/sentence_mistakes_section.dart';
import 'package:sign_voice/features/learning/sentence_unit_screen.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/learning/sentence_service.dart';
import 'package:video_player_platform_interface/video_player_platform_interface.dart';

import 'sentence_fixtures.dart';
import 'sentence_mistakes_test.dart'
    show sentenceMistakesFixture, sentenceMistakeText;
import 'sign_video_dialog_test.dart' show FakeSignPlayer;
import 'v47_learning_performance_test.dart' show loadV47Fonts;

void main() {
  setUpAll(loadV47Fonts);
  testWidgets(
    'notebook retries errors and returns to page one when receipts expire',
    (tester) async {
      final service = ShrinkingSentenceNotebookService();
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: SentenceMistakesSection(service: service),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Thử lại'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Trang sau'));
      await tester.tap(find.text('Trang sau'));
      await tester.pumpAndSettle();
      expect(service.pages, [1, 1, 2, 1]);
      expect(
        find.text('Chưa có lỗi câu trong 7 ngày gần nhất.'),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox());
      await tester.pumpAndSettle();
    },
  );
  testWidgets('notebook unavailable reason, exact version and 200% layout', (
    tester,
  ) async {
    final previous = VideoPlayerPlatform.instance;
    VideoPlayerPlatform.instance = FakeSignPlayer();
    addTearDown(() => VideoPlayerPlatform.instance = previous);
    tester.view.physicalSize = const Size(390, 1000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final learning = SentenceNotebookFixtureService(),
        sentence = FakeSentenceService();
    final boundary = GlobalKey();
    await tester.pumpWidget(
      Provider<SentenceService>.value(
        value: sentence,
        child: MaterialApp(
          theme: ThemeData.dark(),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context)
                .copyWith(textScaler: const TextScaler.linear(2)),
            child: child!,
          ),
          home: Scaffold(
            body: RepaintBoundary(
              key: boundary,
              child: SingleChildScrollView(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: SentenceMistakesSection(service: learning),
                ),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Không còn khả dụng'), findsOneWidget);
    expect(find.text('Nội dung đã đổi phiên bản.'), findsOneWidget);
    expect(find.text('Luyện lại câu'), findsOneWidget);
    expect(find.text('Giao tiếp hằng ngày'), findsOneWidget);
    expect(find.text('Hiểu nghĩa · Sắp xếp'), findsNWidgets(2));
    final title = tester.widget<Text>(find.text(sentenceMistakeText));
    expect(title.maxLines, 2);
    expect(title.overflow, TextOverflow.ellipsis);
    expect(tester.takeException(), isNull);
    if (const bool.fromEnvironment('W3_CAPTURE')) {
      await tester.runAsync(() async {
        final image =
            await (boundary.currentContext!.findRenderObject()
                    as RenderRepaintBoundary)
                .toImage(pixelRatio: 2);
        final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
        image.dispose();
        await Directory(r'E:\WorkSpace\SignVoice\Image')
            .create(recursive: true);
        await File(
          r'E:\WorkSpace\SignVoice\Image\W3-flutter-notebook-390-200.png',
        ).writeAsBytes(bytes!.buffer.asUint8List());
      });
    }
    await tester.ensureVisible(find.text('Luyện lại câu'));
    await tester.tap(find.text('Luyện lại câu'));
    await tester.pumpAndSettle();
    expect(sentence.startedExercises.single.unitId, kSentenceUnit2Id);
    await tester.pumpWidget(const SizedBox());
    await tester.pumpAndSettle();
  });
  testWidgets('changed notebook version never starts another sentence', (
    tester,
  ) async {
    final sentence = FakeSentenceService();
    await tester.pumpWidget(
      Provider<SentenceService>.value(
        value: sentence,
        child: const MaterialApp(
          home: SentenceUnitScreen(
            topicId: kSentenceTopicId,
            initialUnitId: kSentenceUnit2Id,
            initialContentVersion: 99,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(sentence.startedExercises, isEmpty);
    expect(find.textContaining('Không còn khả dụng:'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
    await tester.pumpAndSettle();
  });
}

class SentenceNotebookFixtureService extends LearningService {
  @override
  Future<SentenceMistakesPage> sentenceMistakes({int page = 1}) async {
    final json = sentenceMistakesFixture();
    final rows = json['items'] as List;
    for (final row in rows) {
      row['unitId'] = kSentenceUnit2Id;
      row['topicId'] = kSentenceTopicId;
    }
    rows[0]['contentVersion'] = 1;
    rows[1]['contentVersion'] = 2;
    return SentenceMistakesPage.decode(json);
  }
}

class ShrinkingSentenceNotebookService extends LearningService {
  final pages = <int>[];
  bool expired = false;
  @override
  Future<SentenceMistakesPage> sentenceMistakes({int page = 1}) async {
    pages.add(page);
    if (pages.length == 1) throw const FormatException();
    if (page == 2) expired = true;
    final json = sentenceMistakesFixture();
    json['counts'] = expired
        ? {'total': 0, 'unresolved': 0, 'resolved': 0, 'unavailable': 0}
        : {'total': 1, 'unresolved': 1, 'resolved': 0, 'unavailable': 20};
    json['pagination'] = {
      'page': page,
      'pageSize': 20,
      'total': expired ? 0 : 21,
      'totalPages': expired ? 0 : 2,
    };
    if (expired) json['items'] = [];
    return SentenceMistakesPage.decode(json);
  }
}
