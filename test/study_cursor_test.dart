import 'package:flutter/material.dart';

import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/features/learning/topic_learning_screen.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/learning/study_cursor.dart';

import 'auth_fixtures.dart';
import 'v102_topic_round_test.dart' show WholeTopicService;

StudyCursor cursor(String id, int version, {int page = 2, int ordinal = 21}) =>
    StudyCursor.fromJson({
      'entryId': id,
      'version': version,
      'page': page,
      'ordinal': ordinal,
      'pageSize': 20,
    });

class CursorService extends WholeTopicService {
  CursorService() : super(43);
  StudyCursor remote = cursor('w-20', 1);
  bool offline = false;
  final pagesRead = <int>[];
  final writes = <String>[];
  @override
  Future<StudyCursor?> studyCursor(
    String topicId, {
    String? entryId,
    String? assignmentId,
  }) async {
    if (offline) throw NetworkException();
    return remote;
  }

  @override
  Future<StudyCursor> saveStudyCursor(
    String topicId,
    String entryId,
    int expectedVersion, {
    String? assignmentId,
  }) async {
    if (offline) throw NetworkException();
    if (expectedVersion != remote.version) {
      throw ApiException(
        message: 'conflict',
        code: 'CURSOR_CONFLICT',
        statusCode: 409,
        details: {
          'entryId': remote.entryId,
          'version': remote.version,
          'page': remote.page,
          'ordinal': remote.ordinal,
          'pageSize': 20,
        },
      );
    }
    writes.add(entryId);
    return remote = cursor(entryId, expectedVersion + 1);
  }

  @override
  Future<LearningPage> topic(
    String id, {
    int page = 1,
    String stage = 'ALL',
    String? assignmentId,
  }) {
    pagesRead.add(page);
    return super.topic(
      id,
      page: page,
      stage: stage,
      assignmentId: assignmentId,
    );
  }
}

class DelayedCursorService extends CursorService {
  final response = Completer<StudyCursor?>();
  @override
  Future<StudyCursor?> studyCursor(
    String topicId, {
    String? entryId,
    String? assignmentId,
  }) => response.future;
}

void main() {
  testWidgets(
    'offline selection survives reopening and explicitly continues after conflict',
    (tester) async {
      SharedPreferences.setMockInitialValues({});
      final auth = await authenticatedProvider();
      addTearDown(auth.dispose);
      final key =
          'signvoice.study.v1:${auth.user!.id}:${DemoLearningService.topicId}';
      final service = CursorService();
      tester.view.physicalSize = const Size(1440, 1000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      Widget screen() => MultiProvider(
        providers: [
          ChangeNotifierProvider<AuthProvider>.value(value: auth),
          Provider<LearningService>.value(value: service),
        ],
        child: const MaterialApp(
          home: TopicLearningScreen(
            topicId: DemoLearningService.topicId,
            study: true,
          ),
        ),
      );
      await tester.pumpWidget(screen());
      await tester.pumpAndSettle();
      service.offline = true;
      final next = find.text('Bài tiếp theo').first;
      await tester.ensureVisible(next);
      await tester.tap(next);
      await tester.pump(const Duration(milliseconds: 700));
      await tester.pumpAndSettle();
      final prefs = await SharedPreferences.getInstance();
      expect(prefs.getStringList('$key:position'), ['2', 'w-21']);
      expect(prefs.getBool('$key:cursorPending'), isTrue);
      expect(find.text('Thử đồng bộ lại'), findsOneWidget);
      expect(service.writes, isEmpty);
      await tester.pumpWidget(const SizedBox.shrink());
      service.offline = false;
      service.remote = cursor('w-22', 2);
      await tester.pumpWidget(screen());
      await tester.pumpAndSettle();
      expect(
        find.text('Vị trí đã thay đổi trên thiết bị khác'),
        findsOneWidget,
      );
      expect(service.writes, isEmpty);
      final continueHere = find.text('Tiếp tục từ đây');
      await tester.ensureVisible(continueHere);
      await tester.tap(continueHere);
      await tester.pump(const Duration(milliseconds: 700));
      await tester.pumpAndSettle();
      expect(service.writes, ['w-21']);
      expect(service.remote.version, 3);
      expect(prefs.getBool('$key:cursorPending'), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pumpWidget(screen());
      await tester.pumpAndSettle();
      expect(find.text('Vị trí đã thay đổi trên thiết bị khác'), findsNothing);
      expect(service.writes, ['w-21']);
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );
  test('late cursor read cannot restore a disposed account or send its pending write', () async {
    final service = DelayedCursorService();
    final sync = StudyCursorSync(service, DemoLearningService.topicId);
    final pending = sync.save('w-21');
    sync.dispose();
    service.response.complete(cursor('w-20', 1));
    await pending;
    expect(sync.current, isNull);
    expect(service.writes, isEmpty);
  });
  for (final pending in [false, true]) {
    testWidgets(
      'Android resumes exact word and preserves pending=$pending across reload',
      (tester) async {
        SharedPreferences.setMockInitialValues({});
        final auth = await authenticatedProvider();
        addTearDown(auth.dispose);
        final key =
            'signvoice.study.v1:${auth.user!.id}:${DemoLearningService.topicId}';
        SharedPreferences.setMockInitialValues({
          '$key:position': pending ? ['2', 'w-21'] : ['1', 'w-0'],
          if (pending) '$key:cursorPending': true,
          if (pending) '$key:seen': ['w-20'],
        });
        final service = CursorService();
        tester.view.physicalSize = const Size(1440, 1000);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        await tester.pumpWidget(
          MultiProvider(
            providers: [
              ChangeNotifierProvider<AuthProvider>.value(value: auth),
              Provider<LearningService>.value(value: service),
            ],
            child: const MaterialApp(
              home: TopicLearningScreen(
                topicId: DemoLearningService.topicId,
                study: true,
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        final prefs = await SharedPreferences.getInstance();
        expect(prefs.getStringList('$key:position'), [
          '2',
          pending ? 'w-21' : 'w-20',
        ]);
        expect(service.pagesRead, [2]);
        expect(service.writes, isEmpty);
        expect(prefs.getStringList('$key:seen'), pending ? ['w-20'] : null);
        if (pending) {
          expect(
            find.text('Vị trí đã thay đổi trên thiết bị khác'),
            findsOneWidget,
          );
          final useSaved = find.text('Dùng vị trí đã lưu');
          await tester.ensureVisible(useSaved);
          await tester.tap(useSaved);
          await tester.pumpAndSettle();
          expect(prefs.getStringList('$key:position'), ['2', 'w-20']);
          expect(prefs.getBool('$key:cursorPending'), isNull);
          expect(service.writes, isEmpty);
        }
        expect(tester.takeException(), isNull);
        await tester.pumpWidget(const SizedBox.shrink());
      },
    );
  }
  test('conflict never overwrites until explicitly choosing to continue; offline retains pending', () async {
    final service = CursorService();
    final sync = StudyCursorSync(service, DemoLearningService.topicId);
    addTearDown(sync.dispose);
    await sync.load();
    service.remote = cursor('w-22', 2);
    await sync.save('w-21');
    expect(sync.conflict?.entryId, 'w-22');
    expect(service.writes, isEmpty);
    sync.continueHere();
    await sync.save('w-21');
    expect(service.writes, ['w-21']);
    service.offline = true;
    await sync.save('w-23');
    expect(sync.status, contains('đồng bộ'));
    expect(sync.current?.version, 3);
  });
  test('decoder rejects invalid versions and pagination', () {
    expect(
      () => StudyCursor.fromJson({
        'entryId': 'x',
        'version': -1,
        'page': 2,
        'ordinal': 21,
        'pageSize': 20,
      }),
      throwsFormatException,
    );
  });
  test('disposing an account discards pending writes', () async {
    final service = CursorService();
    final sync = StudyCursorSync(service, DemoLearningService.topicId);
    await sync.load();
    sync.dispose();
    await sync.save('w-21');
    expect(service.writes, isEmpty);
  });
}
