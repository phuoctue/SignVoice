import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/core/app_route.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/core/theme.dart';
import 'package:sign_voice/features/classrooms/classroom_service.dart';
import 'package:sign_voice/features/classrooms/homework_widgets.dart';
import 'package:sign_voice/features/classrooms/my_classes_screen.dart';
import 'package:sign_voice/features/learning/topic_learning_screen.dart';
import 'package:sign_voice/features/learning/topic_practice_screen.dart';
import 'package:sign_voice/l10n/l10n.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/notifications/notification_destination.dart';
import 'package:sign_voice/widgets/ui.dart';

import 'auth_fixtures.dart';
import 'classroom_fixtures.dart';

const _aid1 = '333333333333333333333333';
const _aid2 = '444444444444444444444444';
const _aid3 = '555555555555555555555555';
const _aid4 = '666666666666666666666666';
const _topicId = '222222222222222222222222';
const _entry1 = '777777777777777777777771';
const _entry2 = '777777777777777777777772';
const _entry3 = '777777777777777777777773';
const _entry4 = '777777777777777777777774';
const _sessionId = '888888888888888888888888';
const _quizId = '999999999999999999999999';

Map<String, dynamic> _assignmentJson({
  required String id,
  required String title,
  required String status,
  int done = 1,
  int total = 5,
  int percent = 20,
  String dueAt = '2026-12-18T10:00:00.000Z',
  int activeSeconds = 0,
  bool late = false,
  String? className = 'Lớp ký hiệu',
  String? cId = classId,
  List<Map<String, dynamic>>? items,
}) => {
  'id': id,
  'classId': ?cId,
  'className': ?className,
  'kind': 'TOPIC',
  'title': title,
  'instructions': 'Xem mẫu và tự nhớ nghĩa.',
  'openAt': '2026-12-16T07:00:00.000Z',
  'dueAt': dueAt,
  'status': 'ACTIVE',
  'itemCount': total,
  'requirements': {'cameraRequired': false},
  'teacherName': 'Cô Mai',
  'my': {
    'done': done,
    'total': total,
    'percent': percent,
    'needsReview': 0,
    'status': status,
    'startedAt': done > 0 ? '2026-12-16T07:01:00.000Z' : null,
    'completedAt': status == 'DONE' || status == 'DONE_LATE'
        ? '2026-12-16T08:00:00.000Z'
        : null,
    'activeSeconds': activeSeconds,
    'accuracy': done > 0 ? 80 : null,
    'late': late,
  },
  'items': ?items,
};

http.Response _json(dynamic body, {int status = 200}) => http.Response(
  jsonEncode(body),
  status,
  headers: {'content-type': 'application/json'},
);

ApiClient _mockApi(
  Future<http.Response> Function(http.Request request) handler,
) => ApiClient(
  client: MockClient(handler),
  tokenStorage: MemoryTokenStore()
    ..accessToken = 'test-access'
    ..refreshToken = 'test-refresh',
);

Future<void> _mountApp(
  WidgetTester tester, {
  required Widget home,
  LearningService? learningService,
  String locale = 'vi',
}) async {
  tester.view.physicalSize = const Size(390, 844);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  final auth = AuthProvider(
    authService: FakeAuthService(restoredUser: testUser()),
  );
  await auth.initialize();
  addTearDown(auth.dispose);
  final state = AppState();
  addTearDown(state.dispose);
  await tester.pumpWidget(
    MultiProvider(
      providers: [
        ChangeNotifierProvider.value(value: auth),
        if (learningService != null) Provider.value(value: learningService),
      ],
      child: AppScope(
        state: state,
        child: MaterialApp(
          locale: Locale(locale),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          theme: makeTheme(dark: false, highContrast: false),
          home: home,
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  group('status mapping and item helpers', () {
    test('maps HWBE1 progress statuses into Cần làm / Trễ hạn / Đã xong buckets', () {
      expect(studentAssignmentBucket('NOT_STARTED'), StudentHomeworkFilter.todo);
      expect(studentAssignmentBucket('IN_PROGRESS'), StudentHomeworkFilter.todo);
      expect(studentAssignmentBucket('LATE'), StudentHomeworkFilter.overdue);
      expect(studentAssignmentBucket('DONE'), StudentHomeworkFilter.done);
      expect(studentAssignmentBucket('DONE_LATE'), StudentHomeworkFilter.done);
    });

    test('filterStudentAssignments sorts by dueAt ascending within bucket', () {
      final later = StudentAssignment.decode(
        _assignmentJson(
          id: _aid2,
          title: 'Bài 2',
          status: 'IN_PROGRESS',
          dueAt: '2026-12-20T10:00:00.000Z',
        ),
      );
      final earlier = StudentAssignment.decode(
        _assignmentJson(
          id: _aid1,
          title: 'Bài 1',
          status: 'NOT_STARTED',
          dueAt: '2026-12-17T10:00:00.000Z',
        ),
      );
      final overdue = StudentAssignment.decode(
        _assignmentJson(
          id: _aid3,
          title: 'Bài 3',
          status: 'LATE',
          late: true,
        ),
      );
      final doneLate = StudentAssignment.decode(
        _assignmentJson(
          id: _aid4,
          title: 'Bài 4',
          status: 'DONE_LATE',
          done: 5,
          percent: 100,
          late: true,
        ),
      );

      final todo = filterStudentAssignments(
        [later, earlier, overdue, doneLate],
        StudentHomeworkFilter.todo,
      );
      expect(todo.map((e) => e.id).toList(), [_aid1, _aid2]);

      final lateList = filterStudentAssignments(
        [later, earlier, overdue, doneLate],
        StudentHomeworkFilter.overdue,
      );
      expect(lateList.map((e) => e.id).toList(), [_aid3]);

      final doneList = filterStudentAssignments(
        [later, earlier, overdue, doneLate],
        StudentHomeworkFilter.done,
      );
      expect(doneList.map((e) => e.id).toList(), [_aid4]);
    });

    test('continueAssignmentItem picks first unfinished item skipping DONE and UNAVAILABLE', () {
      final items = [
        const AssignmentSnapshotItem(
          kind: 'WORD',
          refId: _entry1,
          title: 'mẹ',
          state: 'DONE',
        ),
        const AssignmentSnapshotItem(
          kind: 'WORD',
          refId: _entry2,
          title: 'ẩn',
          state: 'UNAVAILABLE',
        ),
        const AssignmentSnapshotItem(
          kind: 'WORD',
          refId: _entry3,
          title: 'bố',
          state: 'NEEDS_REVIEW',
        ),
        const AssignmentSnapshotItem(
          kind: 'WORD',
          refId: _entry4,
          title: 'anh',
          state: 'TODO',
        ),
      ];
      expect(firstUnfinishedAssignmentItem(items)?.refId, _entry3);
      expect(continueAssignmentItem(items)?.refId, _entry3);

      // All DONE -> falls back to first available item, never UNAVAILABLE.
      final allDone = [
        const AssignmentSnapshotItem(
          kind: 'WORD',
          refId: _entry2,
          title: 'ẩn',
          state: 'UNAVAILABLE',
        ),
        const AssignmentSnapshotItem(
          kind: 'WORD',
          refId: _entry1,
          title: 'mẹ',
          state: 'DONE',
        ),
      ];
      expect(firstUnfinishedAssignmentItem(allDone), isNull);
      expect(continueAssignmentItem(allDone)?.refId, _entry1);

      // All UNAVAILABLE -> null.
      expect(
        continueAssignmentItem(const [
          AssignmentSnapshotItem(
            kind: 'WORD',
            refId: _entry2,
            title: 'ẩn',
            state: 'UNAVAILABLE',
          ),
        ]),
        isNull,
      );
    });

    test('malformed assignment status or item state fails closed', () {
      expect(
        () => StudentAssignment.decode(
          _assignmentJson(id: _aid1, title: 'X', status: 'UNKNOWN'),
        ),
        throwsFormatException,
      );
      expect(
        () => AssignmentSnapshotItem.decode({
          'kind': 'WORD',
          'refId': _entry1,
          'title': 'mẹ',
          'state': 'BROKEN',
        }),
        throwsFormatException,
      );
    });

    test('ASSIGNMENT_NEW notification destination and AppRoute parsing', () {
      const route = '/assignments/$_aid1';
      expect(
        notificationDestination({
          'kind': 'ASSIGNMENT_NEW',
          'route': route,
        }),
        route,
      );
      expect(
        notificationDestination({
          'kind': 'ASSIGNMENT_NEW',
          'route': 'https://evil.example/assignments/$_aid1',
        }),
        '/notifications',
      );
      final parsed = AppRoute.parse(route);
      expect(parsed.known, isTrue);
      expect(parsed.screenId, route);
    });
  });

  group('assignmentId HTTP forwarding', () {
    test('forwards assignmentId on every HWBE1 learning API request', () async {
      final calls = <http.Request>[];
      final api = _mockApi((request) async {
        calls.add(request);
        final path = request.url.path;
        if (path.endsWith('/learning/topics/$_topicId')) {
          return _json({
            'success': true,
            'data': {
              'topic': {'_id': _topicId, 'name': 'Gia đình'},
              'enrolled': true,
              'items': [],
              'summary': {'total': 0},
              'pagination': {'page': 1, 'pages': 1, 'total': 0, 'pageSize': 10},
            },
          });
        }
        if (path.endsWith('/cursor')) {
          return _json({
            'success': true,
            'data': {
              'entryId': _entry1,
              'version': 1,
              'page': 1,
              'ordinal': 1,
              'pageSize': 10,
            },
          });
        }
        if (path.endsWith('/practice-sessions')) {
          return _json({
            'success': true,
            'data': {
              'sessionId': _sessionId,
              'assignmentId': _aid1,
              'status': 'OPEN',
              'page': 1,
              'expiresAt': '2026-12-17T10:00:00.000Z',
              'remaining': 1,
              'questions': [],
            },
          });
        }
        if (path.endsWith('/answers') || path.endsWith('/camera-results')) {
          return _json({
            'success': true,
            'data': {
              'correct': true,
              'attempts': 1,
              'requeue': false,
              'remaining': 0,
            },
          });
        }
        if (path.endsWith('/complete')) {
          return _json({
            'success': true,
            'data': {
              'summary': {'score': 1, 'total': 1},
              'updated': [],
            },
          });
        }
        if (path.contains('/quiz') || path.contains('/quizzes/')) {
          return _json({
            'success': true,
            'data': {
              '_id': _quizId,
              'assignmentId': _aid1,
              'kind': 'VIDEO_RECALL',
              'status': 'DRAFT',
              'questions': [],
              'answers': [],
            },
          });
        }
        return _json({'success': true, 'data': {'enrolled': true}});
      });
      addTearDown(api.dispose);
      final learning = LearningService(client: api);

      await learning.topic(_topicId, page: 1, stage: 'ALL', assignmentId: _aid1);
      await learning.start(_topicId, assignmentId: _aid1);
      await learning.studyCursor(_topicId, entryId: _entry1, assignmentId: _aid1);
      await learning.saveStudyCursor(_topicId, _entry1, 0, assignmentId: _aid1);
      await learning.updateWordProgress(
        _entry1,
        stage: 'REMEMBERED',
        assignmentId: _aid1,
      );
      await learning.createPracticeSession(
        _topicId,
        page: 1,
        assignmentId: _aid1,
      );
      await learning.answerPractice(
        _sessionId,
        questionId: '11111111-1111-1111-1111-111111111111',
        optionId: '22222222-2222-2222-2222-222222222222',
        attempt: 1,
        assignmentId: _aid1,
      );
      await learning.answerCameraPractice(
        _sessionId,
        questionId: '11111111-1111-1111-1111-111111111111',
        attemptId: 'attempt1234',
        assignmentId: _aid1,
      );
      await learning.completePractice(_sessionId, assignmentId: _aid1);
      await learning.startQuiz(_topicId, choice: false, assignmentId: _aid1);
      await learning.saveQuizAnswers(_quizId, ['mẹ'], assignmentId: _aid1);
      await learning.quizHint(_quizId, _entry1, assignmentId: _aid1);
      await learning.checkQuizAnswer(_quizId, _entry1, 'mẹ', assignmentId: _aid1);
      await learning.assessQuizAnswer(
        _quizId,
        _entry1,
        'SAME_MEANING',
        assignmentId: _aid1,
      );
      await learning.submitQuiz(_quizId, assignmentId: _aid1);

      expect(calls, hasLength(15));
      // GET calls carry assignmentId in queryParameters.
      expect(calls[0].url.queryParameters['assignmentId'], _aid1);
      expect(calls[2].url.queryParameters['assignmentId'], _aid1);
      // Every mutation call carries assignmentId in JSON body.
      for (final i in [1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]) {
        final payload = jsonDecode(calls[i].body) as Map<String, dynamic>;
        expect(
          payload['assignmentId'],
          _aid1,
          reason: '${calls[i].method} ${calls[i].url.path} missing assignmentId',
        );
      }
    });
  });

  group('homework UI, pagination, error states and re-consent 2026-12-16', () {
    testWidgets(
      'ACTIVE class shows Bài tập filters, opaque cursor pagination, and opens detail',
      (tester) async {
        final calls = <http.Request>[];
        final api = _mockApi((request) async {
          calls.add(request);
          final path = request.url.path;
          if (path.endsWith('/me/classes')) {
            return _json({
              'success': true,
              'data': {
                'items': [
                  myClassJson(state: 'ACTIVE', current: true)
                    ..['consentVersion'] = homeworkConsentVersion,
                ],
                'invitations': [],
                'nextCursor': null,
              },
            });
          }
          if (path.endsWith('/me/assignments')) {
            final cursor = request.url.queryParameters['cursor'];
            if (cursor == null) {
              return _json({
                'success': true,
                'data': {
                  'items': [
                    _assignmentJson(
                      id: _aid1,
                      title: 'Gia đình tuần 1',
                      status: 'IN_PROGRESS',
                      done: 2,
                      total: 5,
                      percent: 40,
                    ),
                    _assignmentJson(
                      id: _aid2,
                      title: 'Chào hỏi trễ',
                      status: 'LATE',
                      done: 1,
                      total: 4,
                      percent: 25,
                      late: true,
                    ),
                  ],
                  'nextCursor': 'opaque_cursor_page_2',
                },
              });
            }
            if (cursor == 'opaque_cursor_page_2') {
              return _json({
                'success': true,
                'data': {
                  'items': [
                    _assignmentJson(
                      id: _aid3,
                      title: 'Số đếm xong',
                      status: 'DONE',
                      done: 3,
                      total: 3,
                      percent: 100,
                    ),
                  ],
                  'nextCursor': null,
                },
              });
            }
          }
          return _json({'success': true, 'data': {}});
        });
        addTearDown(api.dispose);
        final classroomService = ClassroomService(api: api);
        final learningService = LearningService(client: api);

        await _mountApp(
          tester,
          home: MyClassesScreen(
            service: classroomService,
            learningService: learningService,
          ),
          learningService: learningService,
        );

        expect(find.text('Bài tập'), findsOneWidget);
        expect(find.text('Gia đình tuần 1'), findsOneWidget);
        expect(find.text('40% · 2/5'), findsOneWidget);
        expect(find.textContaining('Hạn nộp:'), findsOneWidget);

        // Load page 2 via opaque cursor.
        final loadMore = find.byKey(const ValueKey('hw-load-more-$classId'));
        expect(loadMore, findsOneWidget);
        await tester.ensureVisible(loadMore);
        await tester.tap(loadMore);
        await tester.pumpAndSettle();

        final assignmentCalls = calls
            .where((r) => r.url.path.endsWith('/me/assignments'))
            .toList();
        expect(assignmentCalls, hasLength(2));
        expect(assignmentCalls[0].url.queryParameters['classId'], classId);
        expect(assignmentCalls[0].url.queryParameters['cursor'], isNull);
        expect(
          assignmentCalls[1].url.queryParameters['cursor'],
          'opaque_cursor_page_2',
        );
        expect(loadMore, findsNothing);

        // Filter to Trễ hạn.
        await tester.tap(find.byKey(const ValueKey('hw-filter-$classId-overdue')));
        await tester.pumpAndSettle();
        expect(find.text('Chào hỏi trễ'), findsOneWidget);
        expect(find.text('Gia đình tuần 1'), findsNothing);

        // Filter to Đã xong.
        await tester.tap(find.byKey(const ValueKey('hw-filter-$classId-done')));
        await tester.pumpAndSettle();
        expect(find.text('Số đếm xong'), findsOneWidget);
        expect(find.text('100% · 3/3'), findsOneWidget);
        expect(find.text('Chào hỏi trễ'), findsNothing);
      },
    );

    testWidgets(
      'shows Tính năng bài tập chưa sẵn sàng on 404/501 with retry and no fake data',
      (tester) async {
        var status = 501;
        final api = _mockApi((request) async {
          if (request.url.path.endsWith('/me/classes')) {
            return _json({
              'success': true,
              'data': {
                'items': [
                  myClassJson(state: 'ACTIVE', current: true)
                    ..['consentVersion'] = homeworkConsentVersion,
                ],
                'invitations': [],
                'nextCursor': null,
              },
            });
          }
          if (request.url.path.endsWith('/me/assignments')) {
            if (status == 501 || status == 404) {
              return _json({
                'success': false,
                'error': {'code': 'NOT_IMPLEMENTED', 'message': 'Not ready'},
              }, status: status);
            }
            return _json({
              'success': true,
              'data': {
                'items': [
                  _assignmentJson(
                    id: _aid1,
                    title: 'Bài tập thật',
                    status: 'NOT_STARTED',
                    done: 0,
                    total: 2,
                    percent: 0,
                  ),
                ],
                'nextCursor': null,
              },
            });
          }
          return _json({'success': true, 'data': {}});
        });
        addTearDown(api.dispose);

        await _mountApp(
          tester,
          home: MyClassesScreen(service: ClassroomService(api: api)),
        );

        expect(find.text('Tính năng bài tập chưa sẵn sàng'), findsOneWidget);
        expect(find.text('Bài tập thật'), findsNothing);

        status = 404;
        final retry = find.byKey(const ValueKey('hw-retry-$classId'));
        await tester.ensureVisible(retry);
        await tester.tap(retry);
        await tester.pumpAndSettle();
        expect(find.text('Tính năng bài tập chưa sẵn sàng'), findsOneWidget);

        status = 200;
        await tester.ensureVisible(retry);
        await tester.tap(retry);
        await tester.pumpAndSettle();
        expect(find.text('Bài tập thật'), findsOneWidget);
        expect(find.text('Tính năng bài tập chưa sẵn sàng'), findsNothing);
      },
    );

    testWidgets(
      're-consent banner for 2026-12-16 uses existing POST /classes/:id/consent call',
      (tester) async {
        final writes = <http.Request>[];
        var consented = false;
        final api = _mockApi((request) async {
          if (request.method != 'GET') writes.add(request);
          if (request.url.path.endsWith('/me/classes')) {
            return _json({
              'success': true,
              'data': {
                'items': [
                  myClassJson(state: 'ACTIVE', current: consented)
                    ..['consentVersion'] = homeworkConsentVersion,
                ],
                'invitations': [],
                'nextCursor': null,
              },
            });
          }
          if (request.url.path.endsWith('/consent')) {
            consented = true;
            return _json({
              'success': true,
              'data': {'consentVersion': homeworkConsentVersion},
            });
          }
          if (request.url.path.endsWith('/me/assignments')) {
            return _json({
              'success': true,
              'data': {'items': [], 'nextCursor': null},
            });
          }
          return _json({'success': true, 'data': {}});
        });
        addTearDown(api.dispose);

        await _mountApp(
          tester,
          home: MyClassesScreen(service: ClassroomService(api: api)),
        );

        expect(find.textContaining('2026-12-16'), findsOneWidget);
        await tester.tap(find.widgetWithText(AppButton, 'Xem lại và đồng ý'));
        await tester.pumpAndSettle();
        expect(find.textContaining('Phiên bản 2026-12-16'), findsOneWidget);

        final checkbox = find.byType(CheckboxListTile);
        await tester.ensureVisible(checkbox);
        await tester.tap(checkbox);
        await tester.pumpAndSettle();

        final confirm = find.widgetWithText(AppButton, 'Xem lại và đồng ý').first;
        await tester.ensureVisible(confirm);
        await tester.tap(confirm);
        await tester.pumpAndSettle();

        expect(writes, hasLength(1));
        expect(writes.single.url.path, endsWith('/classes/$classId/consent'));
        expect(jsonDecode(writes.single.body), {
          'consentVersion': '2026-12-16',
          'eligibilityConfirmed': true,
        });
        expect(find.text('Bài tập'), findsOneWidget);
      },
    );

    testWidgets(
      'AssignmentDetailScreen resolves /assignments/:aid, taps Làm tiếp, and forwards assignmentId to learning + progress write',
      (tester) async {
        final calls = <http.Request>[];
        final api = _mockApi((request) async {
          calls.add(request);
          final path = request.url.path;
          if (path.endsWith('/me/assignments')) {
            return _json({
              'success': true,
              'data': {
                'items': [
                  _assignmentJson(
                    id: _aid1,
                    title: 'Gia đình tuần 1',
                    status: 'IN_PROGRESS',
                    done: 1,
                    total: 3,
                    percent: 33,
                  ),
                ],
                'nextCursor': null,
              },
            });
          }
          if (path.endsWith('/classes/$classId/assignments/$_aid1')) {
            return _json({
              'success': true,
              'data': _assignmentJson(
                id: _aid1,
                title: 'Gia đình tuần 1',
                status: 'IN_PROGRESS',
                done: 1,
                total: 3,
                percent: 33,
                activeSeconds: 95,
                items: [
                  {
                    'kind': 'WORD',
                    'refId': _entry1,
                    'title': 'mẹ',
                    'state': 'DONE',
                  },
                  {
                    'kind': 'WORD',
                    'refId': _entry2,
                    'title': 'bố',
                    'state': 'TODO',
                  },
                  {
                    'kind': 'WORD',
                    'refId': _entry3,
                    'title': 'ông',
                    'state': 'UNAVAILABLE',
                  },
                ],
              ),
            });
          }
          if (path.endsWith('/dictionary/$_entry2')) {
            return _json({
              'success': true,
              'data': {
                '_id': _entry2,
                'word': 'bố',
                'categoryId': {'_id': _topicId, 'name': 'Gia đình'},
              },
            });
          }
          if (path.endsWith('/learning/topics/$_topicId/start')) {
            return _json({'success': true, 'data': {'enrolled': true}});
          }
          if (path.endsWith('/learning/topics/$_topicId/cursor')) {
            return _json({
              'success': true,
              'data': {
                'entryId': _entry2,
                'version': 0,
                'page': 1,
                'ordinal': 2,
                'pageSize': 10,
              },
            });
          }
          if (path.endsWith('/learning/topics/$_topicId')) {
            return _json({
              'success': true,
              'data': {
                'topic': {'_id': _topicId, 'name': 'Gia đình'},
                'enrolled': true,
                'summary': {'total': 2, 'learning': 1, 'remembered': 1, 'review': 0},
                'items': [
                  {
                    '_id': _entry1,
                    'word': 'mẹ',
                    'definition': 'Người mẹ',
                    'stage': 'REMEMBERED',
                    'unlocked': true,
                    'cameraStatus': 'NONE',
                  },
                  {
                    '_id': _entry2,
                    'word': 'bố',
                    'definition': 'Người bố',
                    'stage': 'LEARNING',
                    'unlocked': true,
                    'cameraStatus': 'NONE',
                  },
                ],
                'pagination': {'page': 1, 'pages': 1, 'total': 2, 'pageSize': 10},
              },
            });
          }
          if (path.endsWith('/learning/words/$_entry2/progress')) {
            return _json({
              'success': true,
              'data': {'entryId': _entry2, 'stage': 'REMEMBERED'},
            });
          }
          return _json({'success': true, 'data': {}});
        });
        addTearDown(api.dispose);
        final classroomService = ClassroomService(api: api);
        final learningService = LearningService(client: api);

        // Opened without classId (as from ASSIGNMENT_NEW notification route /assignments/:aid).
        await _mountApp(
          tester,
          home: AssignmentDetailScreen(
            assignmentId: _aid1,
            service: classroomService,
            learningService: learningService,
          ),
          learningService: learningService,
        );

        expect(find.text('Gia đình tuần 1'), findsWidgets);
        expect(find.text('mẹ'), findsOneWidget);
        expect(find.text('bố'), findsOneWidget);
        expect(find.text('ông'), findsOneWidget);
        expect(find.text('Đã xong'), findsOneWidget);
        expect(find.text('Chưa làm'), findsOneWidget);
        expect(find.text('Không khả dụng'), findsOneWidget);

        // Tap "Làm tiếp" -> must pick first unfinished item (_entry2 "bố"), never general review.
        await tester.tap(find.byKey(const Key('hw-continue-btn')));
        await tester.pumpAndSettle();

        expect(find.byType(TopicLearningScreen), findsOneWidget);
        expect(
          calls.any((r) => r.url.path.endsWith('/dictionary/$_entry2')),
          isTrue,
        );
        final startCall = calls.firstWhere(
          (r) => r.url.path.endsWith('/learning/topics/$_topicId/start'),
        );
        expect(jsonDecode(startCall.body), {'assignmentId': _aid1});

        final topicCalls = calls
            .where((r) => r.url.path.endsWith('/learning/topics/$_topicId'))
            .toList();
        expect(topicCalls, isNotEmpty);
        expect(
          topicCalls.every((r) => r.url.queryParameters['assignmentId'] == _aid1),
          isTrue,
        );

        // Mark word remembered inside assignment context -> PATCH /learning/words/:id/progress carries assignmentId.
        final markBtn = find.byKey(const ValueKey('lesson-mark-remembered'));
        await tester.ensureVisible(markBtn);
        await tester.tap(markBtn);
        await tester.pumpAndSettle();

        final progressWrite = calls.firstWhere(
          (r) => r.url.path.endsWith('/learning/words/$_entry2/progress'),
        );
        expect(progressWrite.method, 'PATCH');
        expect(jsonDecode(progressWrite.body), {
          'stage': 'REMEMBERED',
          'assignmentId': _aid1,
        });
      },
    );

    testWidgets(
      'practice session flow inside assignment forwards assignmentId on create, answer, and complete',
      (tester) async {
        final calls = <http.Request>[];
        var solved = false;
        final api = _mockApi((request) async {
          calls.add(request);
          final path = request.url.path;
          if (path.endsWith('/learning/topics/$_topicId/practice-sessions')) {
            return _json({
              'success': true,
              'data': {
                'sessionId': _sessionId,
                'assignmentId': _aid1,
                'status': 'OPEN',
                'page': 1,
                'expiresAt': '2099-01-01T00:00:00.000Z',
                'remaining': 1,
                'questions': [
                  {
                    'questionId': '11111111-1111-1111-1111-111111111111',
                    'type': 'quiz',
                    'direction': 'VIDEO_TO_MEANING',
                    'prompt': {'videoUrl': null, 'posterUrl': null},
                    'options': [
                      {
                        'optionId': '22222222-2222-2222-2222-222222222222',
                        'label': 'bố',
                      },
                      {
                        'optionId': '33333333-3333-3333-3333-333333333333',
                        'label': 'mẹ',
                      },
                    ],
                    'attempts': 0,
                    'lastCorrect': null,
                    'solved': false,
                    'exhausted': false,
                  },
                ],
              },
            });
          }
          if (path.endsWith('/learning/practice-sessions/$_sessionId/answers')) {
            solved = true;
            return _json({
              'success': true,
              'data': {
                'correct': true,
                'attempts': 1,
                'requeue': false,
                'remaining': 0,
                'correctOptionId': '22222222-2222-2222-2222-222222222222',
              },
            });
          }
          if (path.endsWith('/learning/practice-sessions/$_sessionId')) {
            return _json({
              'success': true,
              'data': {
                'sessionId': _sessionId,
                'assignmentId': _aid1,
                'status': 'OPEN',
                'page': 1,
                'expiresAt': '2099-01-01T00:00:00.000Z',
                'remaining': solved ? 0 : 1,
                'questions': [
                  {
                    'questionId': '11111111-1111-1111-1111-111111111111',
                    'type': 'quiz',
                    'direction': 'VIDEO_TO_MEANING',
                    'prompt': {'videoUrl': null, 'posterUrl': null},
                    'options': [
                      {
                        'optionId': '22222222-2222-2222-2222-222222222222',
                        'label': 'bố',
                      },
                      {
                        'optionId': '33333333-3333-3333-3333-333333333333',
                        'label': 'mẹ',
                      },
                    ],
                    'attempts': solved ? 1 : 0,
                    'lastCorrect': solved ? true : null,
                    'solved': solved,
                    'exhausted': false,
                    if (solved)
                      'correctOptionId': '22222222-2222-2222-2222-222222222222',
                  },
                ],
              },
            });
          }
          if (path.endsWith('/learning/practice-sessions/$_sessionId/complete')) {
            return _json({
              'success': true,
              'data': {
                'summary': {'score': 1, 'total': 1},
                'updated': [
                  {
                    'entryId': _entry2,
                    'stage': 'REMEMBERED',
                    'nextReviewAt': null,
                    'promoted': true,
                  },
                ],
              },
            });
          }
          return _json({'success': true, 'data': {}});
        });
        addTearDown(api.dispose);
        final learningService = LearningService(client: api);

        await _mountApp(
          tester,
          home: TopicPracticeScreen(
            topicId: _topicId,
            page: 1,
            service: learningService,
            assignmentId: _aid1,
          ),
          learningService: learningService,
        );

        await tester.tap(find.byKey(const ValueKey('practice-choice-0')));
        await tester.pumpAndSettle();
        await tester.tap(find.widgetWithText(AppButton, 'Kiểm tra'));
        await tester.pumpAndSettle();
        await tester.tap(find.widgetWithText(AppButton, 'Xem kết quả'));
        await tester.pumpAndSettle();

        final createCall = calls.firstWhere(
          (r) => r.url.path.endsWith('/practice-sessions'),
        );
        final answerCall = calls.firstWhere(
          (r) => r.url.path.endsWith('/answers'),
        );
        final completeCall = calls.firstWhere(
          (r) => r.url.path.endsWith('/complete'),
        );
        expect(jsonDecode(createCall.body)['assignmentId'], _aid1);
        expect(jsonDecode(answerCall.body)['assignmentId'], _aid1);
        expect(jsonDecode(completeCall.body)['assignmentId'], _aid1);
      },
    );

    testWidgets(
      'AssignmentDetailScreen stays on error notice when word lookup fails and never opens general review',
      (tester) async {
        final api = _mockApi((request) async {
          final path = request.url.path;
          if (path.endsWith('/classes/$classId/assignments/$_aid1')) {
            return _json({
              'success': true,
              'data': _assignmentJson(
                id: _aid1,
                title: 'Ôn gia đình',
                status: 'IN_PROGRESS',
                done: 0,
                total: 1,
                percent: 0,
                items: [
                  {
                    'kind': 'WORD',
                    'refId': _entry2,
                    'title': 'bố',
                    'state': 'NEEDS_REVIEW',
                  },
                ],
              ),
            });
          }
          if (path.endsWith('/dictionary/$_entry2')) {
            return _json({
              'success': false,
              'error': {'code': 'DICT_ENTRY_NOT_FOUND', 'message': 'Not found'},
            }, status: 404);
          }
          return _json({'success': true, 'data': {}});
        });
        addTearDown(api.dispose);

        await _mountApp(
          tester,
          home: AssignmentDetailScreen(
            classId: classId,
            assignmentId: _aid1,
            service: ClassroomService(api: api),
          ),
        );

        await tester.tap(find.byKey(const ValueKey('hw-item-$_entry2')));
        await tester.pumpAndSettle();

        expect(find.byType(AssignmentDetailScreen), findsOneWidget);
        expect(find.byType(TopicLearningScreen), findsNothing);
        expect(
          find.text('Chưa mở được mục bài tập này. Vui lòng thử lại.'),
          findsOneWidget,
        );
      },
    );
  });
}
