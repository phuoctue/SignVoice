import 'dart:async';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/learning_assistant_card.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'auth_fixtures.dart';
import 'v102_topic_round_test.dart' show WholeTopicService;
import 'v47_learning_performance_test.dart' show loadV47Fonts;

class LinkedTopicService extends WholeTopicService {
  LinkedTopicService() : super(23);
  @override
  List<LearningRecord> get words => super.words.indexed
      .map(
        (pair) => {
          ...pair.$2,
          '_id': (pair.$1 + 1).toRadixString(16).padLeft(24, '0'),
          'stage': pair.$1 < 21 ? 'REMEMBERED' : 'LEARNING',
        },
      )
      .toList();
}

class AssistantService extends DemoLearningService {
  int calls = 0;
  @override
  Future<LearningRecord> assistant() async {
    calls++;
    return {
      'actions': [
        {
          'kind': 'review',
          'label': 'Ôn 3 từ',
          'detail': 'Ưu tiên ôn từ đến hạn.',
          'topicId': DemoLearningService.topicId,
        },
        {'kind': 'goal', 'label': 'Xem mục tiêu tuần', 'detail': 'Còn 5 từ.'},
        {
          'kind': 'explore',
          'label': 'Chọn chủ đề để học',
          'detail': 'Bắt đầu chủ đề mới.',
        },
      ],
      'weekly': {
        'source': 'rules',
        'text': 'Tuần này đã học 3/35 từ. Hãy ôn đều.',
      },
    };
  }
}

void main() {
  setUpAll(loadV47Fonts);
  setUp(() => SharedPreferences.setMockInitialValues({}));
  testWidgets(
    'assistant lesson deep link overrides saved position and opens the requested word',
    (tester) async {
      SharedPreferences.setMockInitialValues({});
      final auth = await authenticatedProvider();
      addTearDown(auth.dispose);
      final word = 22.toRadixString(16).padLeft(24, '0');
      final key =
          'signvoice.study.v1:${auth.user!.id}:${DemoLearningService.topicId}';
      SharedPreferences.setMockInitialValues({
        '$key:position': ['1', 1.toRadixString(16).padLeft(24, '0')],
      });
      await tester.pumpWidget(
        SignVoiceApp(
          auth: auth,
          state: AppState(),
          learningService: LinkedTopicService(),
          initialScreen:
              '/learn/topic/${DemoLearningService.topicId}?study=1&page=2&word=$word',
        ),
      );
      await tester.pumpAndSettle();
      final prefs = await SharedPreferences.getInstance();
      expect(prefs.getStringList('$key:position'), ['2', word]);
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );
  testWidgets('studying hub uses one assistant without old AI buttons', (
    tester,
  ) async {
    final auth = await authenticatedProvider();
    addTearDown(auth.dispose);
    final service = AssistantService()..enrolled = true;
    await tester.pumpWidget(
      SignVoiceApp(
        auth: auth,
        state: AppState(),
        learningService: service,
        initialScreen: '/learn?tab=1',
      ),
    );
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(
      find.byKey(const ValueKey('learning-assistant')),
      300,
      scrollable: find.byType(Scrollable).first,
    );
    expect(find.text('Trợ lý học tập'), findsOneWidget);
    expect(find.text('Phân tích tiến độ cá nhân'), findsNothing);
    expect(find.text('Gợi ý ôn tập'), findsNothing);
    expect(service.calls, 1);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
  });
  testWidgets(
    'assistant loads once, displays three direct actions and weekly source',
    (tester) async {
      final pending = Completer<LearningRecord>();
      int calls = 0;
      String? selected;
      final boundary = GlobalKey();
      await tester.pumpWidget(
        RepaintBoundary(
          key: boundary,
          child: MaterialApp(
            home: Scaffold(
              body: SingleChildScrollView(
                child: LearningAssistantCard(
                  load: () {
                    calls++;
                    return pending.future;
                  },
                  onAction: (action) async {
                    selected = action['kind'] as String;
                  },
                ),
              ),
            ),
          ),
        ),
      );
      expect(find.text('Đang chuẩn bị kế hoạch học…'), findsOneWidget);
      pending.complete({
        'actions': [
          {
            'kind': 'review',
            'label': 'Ôn 3 từ',
            'detail': 'Ưu tiên từ đến hạn.',
          },
          {
            'kind': 'practice',
            'label': 'Luyện lại “Chào”',
            'detail': 'Điểm camera tốt nhất 40%.',
          },
          {
            'kind': 'lesson',
            'label': 'Học tiếp bài 2',
            'detail': 'Còn 5 từ để đạt mục tiêu tuần.',
          },
        ],
        'weekly': {
          'source': 'rules',
          'text': 'Tuần này đã học 3/35 từ. Tăng 2 từ so với cùng thời điểm tuần trước.',
        },
      });
      await tester.pumpAndSettle();
      expect(find.text('Trợ lý học tập'), findsOneWidget);
      expect(find.text('Hôm nay nên làm'), findsOneWidget);
      expect(find.text('Tuần này'), findsOneWidget);
      expect(find.text('Tổng hợp từ dữ liệu học tập'), findsOneWidget);
      await tester.tap(find.text('Ôn 3 từ'));
      await tester.pump();
      expect(selected, 'review');
      expect(calls, 1);
      expect(tester.takeException(), isNull);
      if (const bool.fromEnvironment('V125_CAPTURE')) {
        await tester.runAsync(() async {
          final render =
              boundary.currentContext!.findRenderObject()!
                  as RenderRepaintBoundary;
          final image = await render.toImage();
          final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
          image.dispose();
          final file = File('E:/WorkSpace/SignVoice/Image/V125-flutter.png');
          await file.parent.create(recursive: true);
          await file.writeAsBytes(bytes!.buffer.asUint8List());
        });
      }
    },
  );
  testWidgets(
    'assistant actions reflow at 390 with large text and 48dp targets',
    (tester) async {
      tester.view.physicalSize = const Size(390, 1000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final boundary = GlobalKey();
      String? selected;
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.dark(),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context)
                .copyWith(textScaler: const TextScaler.linear(1.6)),
            child: child!,
          ),
          home: Scaffold(
            body: SingleChildScrollView(
              child: RepaintBoundary(
                key: boundary,
                child: LearningAssistantCard(
                  load: AssistantService().assistant,
                  onAction: (action) async {
                    selected = action['kind'] as String;
                  },
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      for (final label in [
        'Ôn 3 từ',
        'Xem mục tiêu tuần',
        'Chọn chủ đề để học',
      ]) {
        final button = find.widgetWithText(TextButton, label);
        await tester.ensureVisible(button);
        expect(tester.getSize(button).height, greaterThanOrEqualTo(48));
      }
      await tester.ensureVisible(find.text('Ôn 3 từ'));
      await tester.tap(find.text('Ôn 3 từ'));
      await tester.pumpAndSettle();
      expect(selected, 'review');
      expect(tester.takeException(), isNull);
      if (const bool.fromEnvironment('V134_CAPTURE')) {
        await tester.runAsync(() async {
          final render =
              boundary.currentContext!.findRenderObject()!
                  as RenderRepaintBoundary;
          final image = await render.toImage();
          final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
          image.dispose();
          await File(
            'E:/WorkSpace/SignVoice/Image/V134-after-flutter-390-large-dark.png',
          ).writeAsBytes(bytes!.buffer.asUint8List());
        });
      }
    },
  );
  testWidgets('assistant error can be retried at narrow width and large text', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(360, 1000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    int calls = 0;
    await tester.pumpWidget(
      MaterialApp(
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context)
              .copyWith(textScaler: const TextScaler.linear(1.6)),
          child: child!,
        ),
        home: Scaffold(
          body: SingleChildScrollView(
            child: LearningAssistantCard(
              load: () async {
                if (++calls == 1) throw Exception('offline');
                return {
                  'actions': <LearningRecord>[],
                  'weekly': {
                    'source': 'ai',
                    'text': 'Bạn học đều. Hãy tiếp tục xem mẫu.',
                  },
                };
              },
              onAction: (_) async {},
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(
      find.text('Chưa tải được trợ lý học tập. Hãy thử lại.'),
      findsOneWidget,
    );
    await tester.tap(find.text('Thử lại'));
    await tester.pumpAndSettle();
    expect(find.text('Nhận xét có AI hỗ trợ'), findsOneWidget);
    expect(find.text('Hôm nay bạn đã hoàn thành mục tiêu!'), findsOneWidget);
    expect(calls, 2);
    expect(tester.takeException(), isNull);
  });
}
