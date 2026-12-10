import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:sign_voice/features/learning/learning_notebook_models.dart';
import 'package:sign_voice/features/learning/today_queue_card.dart';
import 'package:sign_voice/features/learning/today_review_screen.dart';
import 'package:sign_voice/features/learning/mistakes_screen.dart';
import 'package:sign_voice/features/learning/admin_hard_words.dart';
import 'package:sign_voice/services/admin/admin_learning_service.dart';
import 'package:sign_voice/services/learning/learning_service.dart';

import 'learning_notebook_decoder_test.dart';

const entryId = '111111111111111111111111';
const topicId = '222222222222222222222222';
Map<String, dynamic> wordFixture({bool resolved = false}) => {
  '_id': entryId,
  'entryId': entryId,
  'word': 'Gia đình và những người thân',
  'topicId': topicId,
  'topicName': 'Cuộc sống hằng ngày',
  'attempts': 3,
  'misses': 2,
  'missRate': 67,
  'resolved': resolved,
  'latestMatched': resolved,
  'lastWrongAt': '2026-12-08T06:00:00.000Z',
  'lastReviewedAt': '2026-12-08T07:00:00.000Z',
};
Map<String, dynamic> queueData() => queueFixture()
  ..['items'] = [
    {
      'type': 'WORD',
      'entryId': entryId,
      'topicId': topicId,
      'topicTitle': 'Gia đình',
      'word': 'Mẹ',
      'stage': 'REVIEW',
      'dueAt': null,
      'stubborn': true,
    },
  ]
  ..['counts'] = {
    'words': 1,
    'sentences': 0,
    'total': 1,
    'reviewedToday': 0,
    'remaining': 10,
  }
  ..['estimatedMinutes'] = 1;

class NotebookService extends LearningService {
  @override
  Future<SentenceMistakesPage> sentenceMistakes({int page = 1}) async => SentenceMistakesPage.decode({
    'windowDays': 7, 'items': [],
    'counts': {'total': 0, 'resolved': 0, 'unresolved': 0, 'unavailable': 0},
    'pagination': {'page': page, 'pageSize': 20, 'total': 0, 'totalPages': 0},
  });
  String state = 'data';
  final queueGate = Completer<ReviewQueue>();
  final mistakesGate = Completer<MistakesPage>();
  final pages = <int>[];
  @override
  Future<ReviewQueue> reviewQueue() async {
    if (state == 'loading') return queueGate.future;
    if (state == 'error') throw const FormatException();
    return ReviewQueue.decode(state == 'empty' ? queueFixture() : queueData());
  }

  @override
  Future<MistakesPage> mistakes({int page = 1}) async {
    pages.add(page);
    if (state == 'loading') return mistakesGate.future;
    if (state == 'error') throw const FormatException();
    return MistakesPage.decode(
      state == 'empty'
          ? mistakesFixture()
          : {
              ...mistakesFixture(),
              'items': [
                wordFixture(),
                wordFixture(resolved: true)
                  ..['entryId'] = '333333333333333333333333'
                  ..['_id'] = '333333333333333333333333',
              ],
              'counts': {'total': 21, 'unresolved': 20, 'resolved': 1},
              'pagination': {
                'page': page,
                'pageSize': 20,
                'total': 21,
                'totalPages': 2,
              },
            },
    );
  }
}

class HardWordsService extends FixtureAdminLearningService {
  String state = 'data';
  final gate = Completer<HardWordsPage>();
  @override
  Future<HardWordsPage> hardWords({int page = 1}) async {
    if (state == 'loading') return gate.future;
    if (state == 'error') throw const FormatException();
    return HardWordsPage.decode({
      'items': state == 'empty'
          ? []
          : [
              {
                'entryId': entryId,
                'word': 'Gia đình',
                'topicId': topicId,
                'topicTitle': 'Cuộc sống',
                'attempts': 10,
                'wrong': 4,
                'wrongRate': .4,
                'cameraAttempts': 8,
                'cameraFailures': 3,
                'cameraFailureRate': .375,
                'topCameraReasons': [
                  {'reason': 'NO_HANDS', 'count': 2},
                ],
              },
            ],
      'pagination': {
        'page': 1,
        'pageSize': 20,
        'total': state == 'empty' ? 0 : 1,
        'totalPages': state == 'empty' ? 0 : 1,
      },
    });
  }
}

Future<void> pumpNotebook(
  WidgetTester tester,
  Widget child,
  NotebookService service,
  Brightness brightness,
) async {
  tester.view.physicalSize = const Size(360, 800);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  await tester.pumpWidget(
    Provider<LearningService>.value(
      value: service,
      child: MaterialApp(
        theme: ThemeData(brightness: brightness),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context)
              .copyWith(textScaler: const TextScaler.linear(1.5)),
          child: child!,
        ),
        home: child,
      ),
    ),
  );
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 300));
}

void main() {
  for (final brightness in Brightness.values) {
    for (final state in ['loading', 'empty', 'error', 'data']) {
      testWidgets('queue card $state $brightness at 360dp large text', (
        tester,
      ) async {
        final service = NotebookService()..state = state;
        await pumpNotebook(
          tester,
          Scaffold(
            body: SingleChildScrollView(
              child: TodayQueueCard(service: service),
            ),
          ),
          service,
          brightness,
        );
        if (state == 'loading') {
          expect(find.byType(CircularProgressIndicator), findsOneWidget);
        }
        if (state == 'empty') {
          expect(find.text('Chưa có từ đến hạn.'), findsOneWidget);
        }
        if (state == 'error') {
          expect(find.text('Ôn hôm nay'), findsNothing);
          expect(find.text('Thử lại lịch ôn'), findsOneWidget);
          service.state = 'data';
          await tester.tap(find.text('Thử lại lịch ôn'));
          await tester.pumpAndSettle();
          expect(find.text('Ôn hôm nay'), findsOneWidget);
        }
        if (state == 'data') {
          expect(find.text('1 từ cần ôn thêm'), findsOneWidget);
        }
        expect(tester.takeException(), isNull);
      });
      testWidgets('today review $state $brightness at 360dp large text', (
        tester,
      ) async {
        final service = NotebookService()..state = state;
        await pumpNotebook(
          tester,
          TodayReviewScreen(service: service),
          service,
          brightness,
        );
        if (state == 'loading') {
          expect(find.byType(CircularProgressIndicator), findsOneWidget);
        }
        if (state == 'empty') {
          expect(find.text('Chưa có từ đến hạn.'), findsOneWidget);
        }
        if (state == 'error') expect(find.text('Thử lại'), findsOneWidget);
        if (state == 'data') {
          expect(find.text('5 phút'), findsOneWidget);
          expect(find.text('10 phút'), findsOneWidget);
          expect(find.text('15 phút'), findsOneWidget);
        }
        expect(tester.takeException(), isNull);
      });
      testWidgets('mistakes $state $brightness at 360dp large text', (
        tester,
      ) async {
        final service = NotebookService()..state = state;
        await pumpNotebook(
          tester,
          MistakesScreen(service: service),
          service,
          brightness,
        );
        if (state == 'loading') {
          expect(find.byType(CircularProgressIndicator), findsOneWidget);
        }
        if (state == 'empty') {
          expect(find.text('Chưa có từ nào trong sổ lỗi.'), findsOneWidget);
        }
        if (state == 'error') expect(find.text('Thử lại'), findsOneWidget);
        if (state == 'data') {
          expect(find.text('Gia đình và những người thân'), findsOneWidget);
          await tester.tap(find.text('Tất cả'));
          await tester.pumpAndSettle();
          expect(find.text('Đã khắc phục'), findsOneWidget);
        }
        expect(tester.takeException(), isNull);
      });
      testWidgets('hard words $state $brightness at 360dp large text', (
        tester,
      ) async {
        final service = NotebookService();
        final admin = HardWordsService()..state = state;
        await pumpNotebook(
          tester,
          Scaffold(body: HardWordsSection(service: admin)),
          service,
          brightness,
        );
        if (state == 'loading') {
          expect(find.byType(CircularProgressIndicator), findsOneWidget);
        }
        if (state == 'empty') {
          expect(find.text('Chưa có dữ liệu từ khó.'), findsOneWidget);
        }
        if (state == 'error') expect(find.text('Thử lại'), findsOneWidget);
        if (state == 'data') {
          expect(find.textContaining('40%'), findsOneWidget);
          expect(find.textContaining('Không thấy bàn tay'), findsOneWidget);
        }
        expect(tester.takeException(), isNull);
      });
    }
  }
}
