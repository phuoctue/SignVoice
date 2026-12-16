import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/features/learning/learning_hub.dart';
import 'package:sign_voice/features/learning/learning_history_screen.dart';
import 'package:sign_voice/features/learning/learning_insights_screen.dart';
import 'package:sign_voice/features/learning/learning_widgets.dart';
import 'package:sign_voice/features/learning/topic_hierarchy.dart';
import 'package:sign_voice/features/learning/topic_learning_screen.dart';
import 'package:sign_voice/features/learning/topic_word_list_screen.dart';
import 'package:sign_voice/services/admin/admin_workspace_service.dart';
import 'package:sign_voice/services/learning/learning_service.dart';

import 'auth_fixtures.dart';

const _parentCommId = '650000000000000000000100';
const _parentFamilyId = '650000000000000000000200';
String _commChildId(int index) =>
    '650000000000000000001${index.toString().padLeft(3, '0')}';
const _familyChild1Id = '650000000000000000002001';

class _TreeAdminService extends AdminWorkspaceService {
  @override
  Future<List<AdminRecord>> activeCategories() async => [
    {
      '_id': _parentCommId,
      'name': 'Giao tiếp và câu hỏi',
      'slug': 'giao-tiep-va-cau-hoi',
      'description': 'Các ký hiệu chào hỏi, hỏi đáp và trò chuyện hằng ngày.',
      'sortOrder': 1,
      'wordCount': 0,
    },
    for (var i = 1; i <= 19; i++)
      {
        '_id': _commChildId(i),
        'name': i == 1
            ? 'Giao tiếp: Chào hỏi và phép lịch sự 1'
            : i == 2
            ? 'Giao tiếp: Chào hỏi và phép lịch sự 2'
            : i == 3
            ? 'Giao tiếp: Câu hỏi thường ngày 1'
            : i == 4
            ? 'Giao tiếp: Câu hỏi thường ngày 2'
            : i <= 6
            ? 'Giao tiếp: Nghe nhìn và nhận biết ${i - 4}'
            : i <= 12
            ? 'Giao tiếp: Nói chuyện và giọng nói ${i - 6}'
            : 'Giao tiếp: Diễn đạt mở rộng ${i - 12}',
        'slug': 'giao-tiep-$i',
        'sortOrder': i,
        'wordCount': i == 3 ? 13 : 10,
        'parentId': _parentCommId,
      },
    {
      '_id': _parentFamilyId,
      'name': 'Gia đình và quan hệ',
      'slug': 'gia-dinh-va-quan-he',
      'sortOrder': 2,
      'wordCount': 0,
    },
    {
      '_id': _familyChild1Id,
      'name': 'Gia đình: Người thân 1',
      'slug': 'gia-dinh-1',
      'sortOrder': 1,
      'wordCount': 12,
      'parentId': _parentFamilyId,
    },
  ];
}

class _FailingTopicsService extends _TreeLearningService {
  bool failed = true;
  @override
  Future<LearningPage> topics({int page = 1, String search = ''}) {
    if (failed) return Future.error(Exception('503'));
    return super.topics(page: page, search: search);
  }
}

class _OfflineLessonService extends _TreeLearningService {
  bool offline = false;
  @override
  Future<LearningPage> topic(
    String id, {
    int page = 1,
    String stage = 'ALL',
    String? assignmentId,
  }) {
    if (offline) {
      return Future.error(Exception('NETWORK_ERROR http://localhost:8001'));
    }
    return super.topic(
      id,
      page: page,
      stage: stage,
      assignmentId: assignmentId,
    );
  }
}

class _TreeLearningService extends DemoLearningService {
  _TreeLearningService() {
    enrolled = true;
  }

  final List<String> startedIds = [];

  static final List<LearningRecord> _subTopicWords = [
    {
      '_id': '660000000000000000000001',
      'word': 'ai',
      'definition': 'Từ dùng để hỏi về người.',
      'stage': 'REMEMBERED',
      'progress': {'stage': 'REMEMBERED'},
    },
    {
      '_id': '660000000000000000000002',
      'word': 'bao nhiêu?',
      'definition': 'Từ dùng để hỏi về số lượng.',
      'stage': 'REMEMBERED',
      'progress': {'stage': 'REMEMBERED'},
    },
    {
      '_id': '660000000000000000000003',
      'word': 'cần không?',
      'definition': 'Hỏi xem người khác có nhu cầu gì không.',
      'stage': 'REMEMBERED',
      'progress': {'stage': 'REMEMBERED'},
    },
    {
      '_id': '660000000000000000000004',
      'word': 'dấu chấm hỏi',
      'definition': 'Ký hiệu biểu thị câu hỏi.',
      'stage': 'LEARNING',
      'progress': {'stage': 'LEARNING'},
    },
    {
      '_id': '660000000000000000000005',
      'word': 'đẹp không?',
      'definition': 'Câu hỏi nhận xét về vẻ ngoài.',
      'aliases': ['xinh khong'],
      'stage': 'LEARNING',
      'cameraStatus': 'NONE',
    },
    {
      '_id': '660000000000000000000006',
      'word': 'đi đâu',
      'definition': 'Hỏi điểm đến của ai đó.',
      'stage': 'LEARNING',
      'cameraStatus': 'NONE',
    },
  ];

  @override
  Future<void> start(String id, {String? assignmentId}) async {
    startedIds.add(id);
    enrolled = true;
  }

  @override
  Future<LearningPage> topics({int page = 1, String search = ''}) async =>
      LearningPage(
        items: [
          {
            '_id': _commChildId(3),
            'name': 'Giao tiếp: Câu hỏi thường ngày 1',
            'wordCount': 13,
            'learnerCount': 42,
            'enrolled': true,
          },
        ],
        total: 1,
      );

  @override
  Future<LearningPage> progress({int page = 1, String stage = 'ALL'}) async =>
      LearningPage(
        items: [
          {
            'topic': {
              '_id': _commChildId(1),
              'name': 'Giao tiếp: Chào hỏi và phép lịch sự 1',
            },
            'summary': {'total': 10, 'remembered': 10, 'learning': 0, 'review': 0},
          },
          {
            'topic': {
              '_id': _commChildId(2),
              'name': 'Giao tiếp: Chào hỏi và phép lịch sự 2',
            },
            'summary': {'total': 10, 'remembered': 10, 'learning': 0, 'review': 0},
          },
          {
            'topic': {
              '_id': _commChildId(3),
              'name': 'Giao tiếp: Câu hỏi thường ngày 1',
            },
            'summary': {'total': 13, 'remembered': 3, 'learning': 10, 'review': 0},
          },
        ],
        total: 3,
        pages: 1,
      );

  @override
  Future<LearningPage> topic(
    String id, {
    int page = 1,
    String stage = 'ALL',
    String? assignmentId,
  }) async {
    if (id == _parentCommId) {
      return LearningPage(
        items: const [],
        total: 0,
        topic: {'_id': id, 'name': 'Giao tiếp và câu hỏi'},
        summary: {'total': 0, 'learning': 0, 'remembered': 0, 'review': 0},
        enrolled: false,
      );
    }
    final filtered = _subTopicWords
        .where((w) => stage == 'ALL' || w['stage'] == stage)
        .toList();
    return LearningPage(
      items: filtered,
      page: 1,
      pages: 1,
      total: filtered.length,
      topic: {
        '_id': id,
        'name': id == _commChildId(2)
            ? 'Giao tiếp: Chào hỏi và phép lịch sự 2'
            : id == _commChildId(4)
            ? 'Giao tiếp: Câu hỏi thường ngày 2'
            : 'Giao tiếp: Câu hỏi thường ngày 1',
        'learnerCount': 42,
      },
      enrolled: enrolled,
      summary: {'total': 13, 'learning': 10, 'remembered': 3, 'review': 0},
    );
  }
}

class _StudyingLearningService extends _TreeLearningService {
  @override
  Future<LearningRecord> assistant() async => {'actions': <LearningRecord>[], 'weekly': <String, dynamic>{}};
  @override
  Future<LearningPage> history({int page = 1, int pageSize = 10, String search = '', String? entryId}) async => LearningPage(items: []);
  @override
  Future<LearningRecord> insights({int days = 7, int page = 1}) async => {};
  @override
  Future<LearningPage> progress({int page = 1, String stage = 'ALL'}) async {
    final result = await super.progress(page: page, stage: stage);
    return LearningPage(
      items: result.items,
      summary: {'total': 33, 'learning': 10, 'remembered': 23, 'review': 3},
    );
  }
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  group('topic_hierarchy pure logic', () {
    test('derives UNSEEN vs LEARNING from progress, seenIds, cameraStatus', () {
      expect(
        deriveWordDisplayStage({'_id': 'a', 'stage': 'LEARNING'}, {}),
        WordDisplayStage.unseen,
      );
      expect(
        deriveWordDisplayStage(
          {'_id': 'a', 'stage': 'LEARNING', 'progress': {'stage': 'LEARNING'}},
          {},
        ),
        WordDisplayStage.learning,
      );
      expect(
        deriveWordDisplayStage({'_id': 'a', 'stage': 'LEARNING'}, {'a'}),
        WordDisplayStage.learning,
      );
      expect(
        deriveWordDisplayStage(
          {'_id': 'a', 'stage': 'LEARNING', 'cameraStatus': 'PASSED'},
          {},
        ),
        WordDisplayStage.learning,
      );
      expect(
        deriveWordDisplayStage({'_id': 'a', 'stage': 'REMEMBERED'}, {}),
        WordDisplayStage.remembered,
      );
      expect(
        deriveWordDisplayStage({'_id': 'a', 'stage': 'REVIEW'}, {}),
        WordDisplayStage.review,
      );
    });

    test('Vietnamese diacritic-insensitive word search matches word, def, alias', () {
      final word = {
        'word': 'đẹp không?',
        'definition': 'Câu hỏi nhận xét về vẻ ngoài.',
        'aliases': ['xinh đẹp'],
      };
      expect(matchesTopicWord(word, 'dep khong'), isTrue);
      expect(matchesTopicWord(word, 've ngoai'), isTrue);
      expect(matchesTopicWord(word, 'xinh dep'), isTrue);
      expect(matchesTopicWord(word, 'gia dinh'), isFalse);
    });

    test('parses hierarchy and resolves parent/child context with position', () {
      final parsed = parseTopicHierarchy('Giao tiếp: Câu hỏi thường ngày 1');
      expect(parsed.group, 'Giao tiếp');
      expect(parsed.shortTitle, 'Câu hỏi thường ngày 1');

      final nodes = decodeCategoryTreeNodes([
        {'_id': _parentCommId, 'name': 'Giao tiếp và câu hỏi', 'wordCount': 0, 'sortOrder': 1},
        for (var i = 1; i <= 19; i++)
          {
            '_id': _commChildId(i),
            'name': 'Giao tiếp: Bài $i',
            'wordCount': 10,
            'sortOrder': i,
            'parentId': _parentCommId,
          },
      ]);

      final parentCtx = resolveCategoryContext(_parentCommId, nodes);
      expect(parentCtx, isA<ParentTopicContext>());
      expect((parentCtx as ParentTopicContext).children.length, 19);
      expect(parentCtx.children.first.difficulty, TopicDifficulty.basic);
      expect(parentCtx.children[8].difficulty, TopicDifficulty.intermediate);
      expect(parentCtx.children.last.difficulty, TopicDifficulty.advanced);

      final childCtx = resolveCategoryContext(_commChildId(3), nodes);
      expect(childCtx, isA<ChildTopicContext>());
      final c = childCtx as ChildTopicContext;
      expect(c.index, 3);
      expect(c.total, 19);
      expect(c.parent.name, 'Giao tiếp và câu hỏi');
      expect(c.prev?.id, _commChildId(2));
      expect(c.next?.id, _commChildId(4));
    });
  });

  Future<void> mountApp(
    WidgetTester tester, {
    required String screen,
    LearningService? learningService,
    AdminWorkspaceService? adminService,
    Size size = const Size(390, 844),
    ThemeMode themeMode = ThemeMode.dark,
    double fontScale = 1.0,
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final auth = await authenticatedProvider();
    addTearDown(auth.dispose);
    final state = AppState()
      ..bindAccount(auth.user!.id, asGuest: false)
      ..themeMode = themeMode
      ..fontScale = fontScale;
    addTearDown(state.dispose);
    await tester.pumpWidget(
      SignVoiceApp(
        auth: auth,
        state: state,
        initialScreen: screen,
        learningService: learningService ?? _TreeLearningService(),
        adminService: adminService ?? _TreeAdminService(),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('cached lesson list warns offline and retry restores the list', (tester) async {
    final service = _OfflineLessonService();
    await mountApp(tester, screen: '/learn/topic/${_commChildId(3)}', learningService: service);
    final scrollable = find.descendant(of: find.byType(CustomScrollView), matching: find.byType(Scrollable)).first;
    await tester.scrollUntilVisible(find.text('ai'), 300, scrollable: scrollable);
    expect(find.text('ai'), findsOneWidget);
    await tester.drag(find.byType(CustomScrollView), const Offset(0, 1800));
    await tester.pumpAndSettle();
    service.offline = true;
    await tester.tap(find.byTooltip('Làm mới'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Đang hiển thị dữ liệu đã lưu'), findsOneWidget);
    final retry = find.text('Thử lại');
    expect(retry, findsOneWidget);
    service.offline = false;
    await tester.ensureVisible(retry);
    await tester.tap(retry);
    await tester.pumpAndSettle();
    expect(retry, findsNothing);
    await tester.scrollUntilVisible(find.text('ai'), 300, scrollable: scrollable);
    expect(find.text('ai'), findsOneWidget);
  });

  testWidgets('route split keeps study=1 on TopicLearningScreen and non-study on TopicWordListScreen', (
    tester,
  ) async {
    await mountApp(tester, screen: '/learn/topic/${_commChildId(3)}');
    expect(find.byType(TopicWordListScreen), findsOneWidget);
    expect(find.byType(TopicLearningScreen), findsNothing);

    await tester.tap(find.byKey(const ValueKey('learn-start')));
    await tester.pumpAndSettle();
    expect(find.byType(TopicLearningScreen), findsOneWidget);
  });

  testWidgets('sub-topic word list shows breadcrumb, position 3/19, Chưa học vs Đang học, filters, legend, search, and friendly Cần ôn empty state', (
    tester,
  ) async {
    await mountApp(tester, screen: '/learn/topic/${_commChildId(3)}');

    // Breadcrumb & position
    expect(find.text('Từ điển'), findsOneWidget);
    expect(find.text('Giao tiếp và câu hỏi'), findsOneWidget);
    expect(find.text('Câu hỏi thường ngày 1'), findsOneWidget);
    expect(find.text('Chủ đề 3/19'), findsOneWidget);
    expect(find.text('23%'), findsOneWidget);
    expect(find.text('Học tiếp'), findsOneWidget);
    expect(find.byTooltip('Bài 4 – dấu chấm hỏi'), findsOneWidget);

    // Chưa học vs Đang học separation
      await tester.scrollUntilVisible(
        find.byKey(const ValueKey('learning-word-660000000000000000000001')),
        240,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('Đã nhớ'), findsWidgets);
      await tester.scrollUntilVisible(
        find.byKey(const ValueKey('learning-word-660000000000000000000005')),
        240,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('Chưa học'), findsWidgets);
      expect(find.text('Đang học'), findsWidgets);
      expect(find.text('Tiếp theo'), findsOneWidget);

      // Stage explanation & expandable legend
    expect(find.byKey(const ValueKey('stage-explanation-ALL')), findsNothing);
    final legendToggle = find.byKey(const ValueKey('topic-stage-legend-toggle'));
    await tester.scrollUntilVisible(legendToggle, -240, scrollable: find.byType(Scrollable).first);
    expect(tester.getSize(legendToggle).height, greaterThanOrEqualTo(48));
    await tester.ensureVisible(legendToggle);
    await tester.pumpAndSettle();
    await tester.tap(legendToggle);
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('topic-stage-legend-panel')), findsOneWidget);
    expect(find.byKey(const ValueKey('stage-explanation-ALL')), findsOneWidget);

    // Vietnamese diacritic-insensitive search within topic
    final searchField = find.byKey(const ValueKey('topic-word-search'));
    await tester.ensureVisible(searchField);
    await tester.pumpAndSettle();
    await tester.enterText(searchField, 'dep khong');
    await tester.pumpAndSettle();
    expect(find.text('đẹp không?'), findsOneWidget);
    expect(find.text('ai'), findsNothing);
    await tester.tap(find.byTooltip('Xóa tìm kiếm'));
    await tester.pumpAndSettle();
    expect(find.text('ai'), findsOneWidget);

    // Switch to Đang học and verify sub-filter Chưa học / Đã mở
    final learningChip = find.byKey(const ValueKey('topic-stage-LEARNING'));
    expect(tester.getSize(learningChip).height, greaterThanOrEqualTo(48));
    await tester.ensureVisible(learningChip);
    await tester.pumpAndSettle();
    await tester.tap(learningChip);
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('stage-explanation-LEARNING')), findsOneWidget);
    await tester.scrollUntilVisible(
      find.text('Chưa học (2)'),
      200,
      scrollable: find.byType(Scrollable).first,
    );
    expect(find.text('Chưa học (2)'), findsOneWidget);
    expect(find.text('Đã mở (1)'), findsOneWidget);

    // Switch to Cần ôn -> friendly empty state
    final reviewChip = find.byKey(const ValueKey('topic-stage-REVIEW'));
    await tester.ensureVisible(reviewChip);
    await tester.pumpAndSettle();
    await tester.tap(reviewChip);
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(
      find.byKey(const ValueKey('topic-review-empty')),
      200,
      scrollable: find.byType(Scrollable).first,
    );
    expect(find.byKey(const ValueKey('topic-review-empty')), findsOneWidget);
    expect(find.text('Không còn từ trong mục này'), findsOneWidget);
    expect(
      find.descendant(
        of: find.byKey(const ValueKey('topic-review-empty')),
        matching: find.textContaining('3 → 7 → 14 → 30 ngày'),
      ),
      findsOneWidget,
    );
    expect(find.text('Học & luyện tập'), findsOneWidget);
    expect(find.text('Tự động nhắc ôn'), findsOneWidget);

    // Tap 'Xem tất cả từ' switches back to ALL
    await tester.ensureVisible(find.text('Xem tất cả từ'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Xem tất cả từ'));
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('stage-explanation-ALL')), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('compact topic summary fits 360dp dark with large text', (
    tester,
  ) async {
    await mountApp(
      tester,
      screen: '/learn/topic/${_commChildId(3)}',
      size: const Size(360, 780),
      themeMode: ThemeMode.dark,
      fontScale: 1.4,
    );
    final header = find.byKey(const ValueKey('topic-header-card'));
    final cta = find.byKey(const ValueKey('learn-start'));
    expect(
      tester.getSize(cta).width,
      closeTo(tester.getSize(header).width - 32, 1),
    );
    final segments = find.byKey(const ValueKey('topic-stage-segments'));
    expect(segments, findsOneWidget);
    expect(find.byKey(const ValueKey('stage-explanation-ALL')), findsNothing);
    expect(tester.takeException(), isNull);
    await tester.tap(
      find.descendant(of: segments, matching: find.text('Đang học')),
    );
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });

  testWidgets('parent topic screen lists children with progress, Cơ bản/Trung cấp hints, search and Học tiếp CTA', (
    tester,
  ) async {
    await mountApp(tester, screen: '/learn/topic/$_parentCommId');

    expect(find.byKey(const ValueKey('parent-topic-header')), findsOneWidget);
    expect(find.text('Giao tiếp và câu hỏi'), findsWidgets);
    expect(find.text('19 chủ đề · 193 ký hiệu · 2/19 xong'), findsOneWidget);
    expect(find.text('Từ điển'), findsNothing);
    expect(
      find.text('Các ký hiệu chào hỏi, hỏi đáp và trò chuyện hằng ngày.'),
      findsNothing,
    );
    expect(
      find.byKey(const ValueKey('parent-status-filter-rail')),
      findsOneWidget,
    );
    final parentContinueContext = find.byKey(
      const ValueKey('parent-continue-context'),
    );
    expect(parentContinueContext, findsOneWidget);
    expect(
      find.descendant(
        of: parentContinueContext,
        matching: find.text('Bài tiếp theo'),
      ),
      findsOneWidget,
    );
    expect(
      find.descendant(
        of: parentContinueContext,
        matching: find.text('Câu hỏi thường ngày 1'),
      ),
      findsOneWidget,
    );
    final learnStart = find.byKey(const ValueKey('learn-start'));
    expect(
      find.descendant(of: learnStart, matching: find.text('Học tiếp')),
      findsOneWidget,
    );
    expect(
      find.bySemanticsLabel('Học tiếp: Câu hỏi thường ngày 1'),
      findsOneWidget,
    );
    expect(find.text('Cơ bản'), findsWidgets);

    // Search child topics without diacritics
    final searchField = find.byKey(const ValueKey('topic-word-search'));
    await tester.ensureVisible(searchField);
    await tester.pumpAndSettle();
    await tester.enterText(searchField, 'noi chuyen');
    await tester.pumpAndSettle();
    expect(find.text('Trung cấp'), findsWidgets);
    expect(find.text('Nói chuyện và giọng nói 1'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('topics failure shows retry with category hierarchy and retains it after retry', (tester) async {
    final service = _FailingTopicsService();
    await mountApp(tester, screen: 'S22', learningService: service);
    final retry = find.text('Thử lại');
    expect(retry, findsOneWidget);
    await tester.ensureVisible(retry);
    service.failed = false;
    await tester.tap(retry);
    await tester.pumpAndSettle();
    expect(retry, findsNothing);
    expect(find.byKey(const ValueKey('hub-tree-group-$_parentCommId')), findsOneWidget);
    service.failed = true;
    await tester.tap(find.byTooltip('Làm mới'));
    await tester.pumpAndSettle();
    expect(retry, findsOneWidget);
    expect(find.byKey(const ValueKey('hub-tree-group-$_parentCommId')), findsOneWidget);
    expect(find.byType(LearningHub), findsOneWidget);
  });

  testWidgets('LearningHub renders collapsible parent/child tree and opens parent topic by tapping its card', (
    tester,
  ) async {
    await mountApp(tester, screen: 'S22');

    expect(find.byType(LearningHub), findsOneWidget);
    expect(find.textContaining('20 chủ đề nhỏ · 2 nhóm'), findsOneWidget);
    expect(find.text('Mở nhóm'), findsNothing);
    expect(find.byKey(const ValueKey('hub-status-filter')), findsOneWidget);
    final groupFinder = find.byKey(const ValueKey('hub-tree-group-$_parentCommId'));
    await tester.scrollUntilVisible(
      groupFinder,
      200,
      scrollable: find.byType(Scrollable).first,
    );
    expect(groupFinder, findsOneWidget);
      await tester.scrollUntilVisible(
        find.byKey(ValueKey('hub-tree-child-${_commChildId(1)}')),
        200,
        scrollable: find.byType(Scrollable).first,
      );

    expect(find.text('Chủ đề 1/19'), findsOneWidget);

    // Tap the card body to open the parent topic.
    final openGroup = find.byKey(const ValueKey('hub-open-parent-$_parentCommId'));
    await tester.scrollUntilVisible(
      openGroup,
      -200,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.pumpAndSettle();
    expect(tester.getSize(openGroup).height, greaterThanOrEqualTo(48));
    await tester.tap(openGroup);
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('parent-topic-header')), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'studying hierarchy wraps review subtitle and starts with collapsed assistant',
    (tester) async {
      await mountApp(
        tester,
        screen: '/learn?tab=1',
        learningService: _StudyingLearningService(),
        size: const Size(360, 780),
        fontScale: 1.4,
      );
      expect(find.text('Lịch sử học tập'), findsNothing);
      expect(find.text('Thống kê & mục tiêu'), findsNothing);
      final review = find.byKey(const ValueKey('studying-review-callout'));
      await tester.scrollUntilVisible(review, 200, scrollable: find.byType(Scrollable).first);
      await tester.pumpAndSettle();
      final subtitle = tester.widget<Text>(
        find.text('Ôn nhanh để củng cố ký hiệu và cập nhật lịch nhắc.'),
      );
      expect(subtitle.maxLines, isNull);
      expect(subtitle.overflow, isNot(TextOverflow.ellipsis));
      final assistant = find.byKey(const ValueKey('learning-assistant'));
      await tester.scrollUntilVisible(assistant, 200, scrollable: find.byType(Scrollable).first);
      await tester.pumpAndSettle();
      expect(find.text('Hôm nay nên làm'), findsNothing);
      final stats = find.byType(LearningSummary);
      await tester.scrollUntilVisible(stats, 200, scrollable: find.byType(Scrollable).first);
      await tester.pumpAndSettle();
      expect(find.text('10 từ'), findsOneWidget);
      expect(find.text('23 từ'), findsOneWidget);
      expect(find.text('3 từ'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  for (final destination in ['Lịch sử học tập', 'Thống kê & mục tiêu']) {
    testWidgets('studying menu keeps $destination reachable', (tester) async {
      await mountApp(
        tester,
        screen: '/learn?tab=1',
        learningService: _StudyingLearningService(),
        size: const Size(360, 780),
      );
      expect(find.text(destination), findsNothing);
      await tester.tap(find.byTooltip('Tùy chọn học tập'));
      await tester.pumpAndSettle();
      final sheet = find.byKey(const ValueKey('learning-options-sheet'));
      expect(sheet, findsOneWidget);
      expect(
        find.descendant(of: sheet, matching: find.byIcon(Icons.history)),
        findsOneWidget,
      );
      expect(
        find.descendant(
          of: sheet,
          matching: find.byIcon(Icons.bar_chart_outlined),
        ),
        findsOneWidget,
      );
      expect(tester.getSize(find.text(destination)).height, lessThan(48));
      await tester.tap(find.text(destination));
      await tester.pumpAndSettle();
      expect(
        destination == 'Lịch sử học tập'
            ? find.byType(LearningHistoryScreen)
            : find.byType(LearningInsightsScreen),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets(
    'compact hub menu and filters fit a 360dp dark phone',
    (tester) async {
      await mountApp(
        tester,
        screen: 'S22',
        size: const Size(360, 780),
        themeMode: ThemeMode.dark,
        fontScale: 2,
      );
      final menu = find.byKey(const ValueKey('learning-menu'));
      expect(tester.getSize(menu).height, greaterThanOrEqualTo(48));
      await tester.tap(menu);
      await tester.pumpAndSettle();
      expect(find.text('Mở rộng tất cả'), findsNothing);
      expect(find.text('Thu gọn tất cả'), findsNothing);
      expect(find.text('Lịch sử học tập'), findsOneWidget);
      expect(find.text('Thống kê & mục tiêu'), findsOneWidget);
      await tester.tapAt(const Offset(340, 100));
      await tester.pumpAndSettle();
      expect(find.byTooltip('Từ điển công khai'), findsOneWidget);
      expect(find.byTooltip('Làm mới'), findsOneWidget);
      expect(find.byTooltip('Ký hiệu yêu thích'), findsOneWidget);
      final filter = find.byKey(const ValueKey('hub-status-filter'));
      await tester.scrollUntilVisible(
        filter,
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.pumpAndSettle();
      expect(tester.getSize(filter).height, greaterThanOrEqualTo(48));
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('renders cleanly on small screen in light theme with large text scale and Semantics', (
    tester,
  ) async {
    final handle = tester.ensureSemantics();
    try {
      await mountApp(
        tester,
        screen: '/learn/topic/${_commChildId(3)}',
        size: const Size(360, 780),
        themeMode: ThemeMode.light,
        fontScale: 1.4,
      );

      expect(find.byType(TopicWordListScreen), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp('Tiến độ chủ đề')), findsOneWidget);
      expect(tester.takeException(), isNull);
    } finally {
      handle.dispose();
    }
  });
}
