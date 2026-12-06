import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/features/home/home_screen.dart';
import 'package:sign_voice/features/learning/collection_screens.dart';
import 'package:sign_voice/features/learning/collection_widgets.dart';
import 'package:sign_voice/features/learning/learning_hub.dart';
import 'package:sign_voice/features/learning/learning_widgets.dart';
import 'package:sign_voice/features/learning/topic_learning_screen.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/widgets/ui.dart';

import '../../test/auth_fixtures.dart';
import '../../test/sign_collections_test.dart' show CollectionsFixture;
import '../../test/toast_fixtures.dart';

class MobileAuthService extends FakeAuthService {
  @override
  Future<Map<String, bool>> oauthProviders() async => {
    'google': false,
    'facebook': false,
  };
}

class OfflineLearningService extends DemoLearningService {
  final collections = CollectionsFixture();
  bool offline = true;
  @override
  Future<LearningPage> topics({int page = 1, String search = ''}) async {
    if (offline) throw ApiException(message: 'Kết nối bị gián đoạn');
    return super.topics(page: page, search: search);
  }

  @override
  Future<LearningRecord> collectionRead(
    String path, {
    int page = 1,
    String search = '',
  }) => collections.collectionRead(path, page: page, search: search);

  @override
  Future<LearningRecord> saveCollectionWord(
    String collectionId,
    LearningRecord word, {
    String? id,
  }) => collections.saveCollectionWord(collectionId, word, id: id);
}

Future<void> tapVisible(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  final target = finder.hitTestable();
  for (var attempt = 0; attempt < 40 && target.evaluate().isEmpty; attempt++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
  expect(target, findsOneWidget);
  await tester.tap(target);
  await tester.pumpAndSettle();
}

Future<void> scrollTo(
  WidgetTester tester,
  Finder page,
  Finder target, {
  double delta = 200,
}) => tester.scrollUntilVisible(
  target,
  delta,
  scrollable: find
      .descendant(of: page, matching: find.byType(Scrollable))
      .first,
);

Finder appBarBack() => find
    .descendant(of: find.byType(AppBar), matching: find.byTooltip('Quay lại'))
    .first;

void runMobileLearningFlows() {
  testWidgets(
    'login, open lesson, practise with reference, rate and see progress',
    (tester) async {
      final auth = AuthProvider(authService: MobileAuthService());
      await auth.initialize();
      final state = AppState();
      final learning = DemoLearningService();
      await tester.pumpWidget(
        SignVoiceApp(
          auth: auth,
          state: state,
          learningService: learning,
          initialScreen: 'S05',
        ),
      );
      await tester.pumpAndSettle();
      await tester.enterText(
        find.byType(TextFormField).at(0),
        'user@example.com',
      );
      await tester.enterText(find.byType(TextFormField).at(1), 'Test1234');
      FocusManager.instance.primaryFocus?.unfocus();
      await tester.pumpAndSettle();
      await tapVisible(tester, find.byKey(const ValueKey('auth-submit')));
      expect(find.byType(HomeScreen), findsOneWidget);
      await tapVisible(
        tester,
        find.widgetWithText(NavigationDestination, 'Học tập'),
      );
      final hub = find.byType(LearningHub);
      final topic = find.text('Chào hỏi');
      expect(hub, findsOneWidget);
      await scrollTo(tester, hub, topic);
      await tapVisible(tester, topic);
      await tapVisible(tester, find.byKey(const ValueKey('learn-start')));
      expect(
        tester
            .widget<TopicLearningScreen>(find.byType(TopicLearningScreen))
            .study,
        isTrue,
      );
      // Reference practice uses the existing self-assessment flow; no camera or API is contacted.
      const wordId = '000000000000000000000010';
      await tapVisible(
        tester,
        find.byKey(const ValueKey('learn-preview-$wordId')),
      );
      expect(find.text('Ý nghĩa'), findsOneWidget);
      expect(find.text('Ví dụ sử dụng'), findsOneWidget);
      await tapVisible(tester, find.byTooltip('Đóng'));
      await tapVisible(
        tester,
        find.byKey(const ValueKey('learn-rate-$wordId-REMEMBERED')),
      );
      expect(
        find.byKey(const ValueKey('learn-rate-$wordId-REMEMBERED')),
        findsNothing,
      );
      await dismissTestToasts(tester);
      await tapVisible(tester, appBarBack());
      await tapVisible(tester, appBarBack());
      await tapVisible(
        tester,
        find.descendant(
          of: find.byType(LearningTabs),
          matching: find.text('Đang học'),
        ),
      );
      final progress = find.text('Đã nhớ 1 / 10 từ');
      await scrollTo(tester, hub, progress);
      expect(progress, findsOneWidget);
      await tester.pumpWidget(const SizedBox());
      auth.dispose();
      state.dispose();
    },
  );

  testWidgets(
    'recover from offline topics and create, reopen and read a personal word',
    (tester) async {
      final auth = await authenticatedProvider();
      final state = AppState();
      final learning = OfflineLearningService();
      await tester.pumpWidget(
        SignVoiceApp(
          key: UniqueKey(),
          auth: auth,
          state: state,
          learningService: learning,
          initialScreen: 'S22',
        ),
      );
      await tester.pumpAndSettle();
      final hub = find.byType(LearningHub);
      final retry = find.text('Thử lại');
      await scrollTo(tester, hub, retry);
      expect(find.text('Kết nối bị gián đoạn'), findsOneWidget);
      learning.offline = false;
      await tapVisible(tester, retry);
      final topic = find.text('Chào hỏi');
      await scrollTo(tester, hub, topic);
      expect(topic, findsOneWidget);
      final collectionsTab = find.text('Bộ sưu tập');
      final collectionList = find.byType(SignCollectionsScreen);
      final collection = find.text('Đi khám bệnh');
      await scrollTo(tester, hub, collectionsTab, delta: -200);
      await tapVisible(tester, collectionsTab);
      await scrollTo(tester, collectionList, collection);
      await tapVisible(tester, collection);
      await tapVisible(tester, find.text('Thêm từ'));
      await tapVisible(tester, find.text('Tạo từ riêng'));
      final fields = find.byType(TextFormField);
      await tester.enterText(fields.at(0), 'Chúc ngủ ngon');
      await tester.enterText(fields.at(1), 'Lời chúc trước khi đi ngủ.');
      await tester.ensureVisible(fields.at(2));
      await tester.enterText(fields.at(2), 'Chúc bạn ngủ ngon.');
      FocusManager.instance.primaryFocus?.unfocus();
      await tester.pumpAndSettle();
      await tapVisible(
        tester,
        find.byKey(const ValueKey('personal-word-save')),
      );
      expect(find.byKey(const ValueKey('personal-word-save')), findsNothing);
      expect(find.text('Chúc ngủ ngon'), findsOneWidget);
      await tapVisible(tester, appBarBack());
      expect(collectionList, findsOneWidget);
      await scrollTo(tester, collectionList, collection);
      await tapVisible(tester, collection);
      final wordName = find.text('Chúc ngủ ngon');
      await scrollTo(tester, find.byType(SignCollectionScreen), wordName);
      final word = find.ancestor(of: wordName, matching: find.byType(AppCard));
      await tapVisible(
        tester,
        find.descendant(of: word, matching: find.text('Xem mẫu ký hiệu')),
      );
      expect(
        find.descendant(
          of: find.byType(LearningWordContent),
          matching: find.text('Lời chúc trước khi đi ngủ.'),
        ),
        findsOneWidget,
      );
      expect(find.text('“Chúc bạn ngủ ngon.”'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
      auth.dispose();
      state.dispose();
    },
  );
}
