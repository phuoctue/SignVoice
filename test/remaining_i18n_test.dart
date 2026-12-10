import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/features/auth/auth_screens.dart';
import 'package:sign_voice/features/home/home_screen.dart';
import 'package:sign_voice/features/home/communication_hub.dart';
import 'package:sign_voice/features/learning/collection_screens.dart';
import 'package:sign_voice/features/library/library_screens.dart';
import 'package:sign_voice/features/notifications/notification_screens.dart';
import 'package:sign_voice/features/profile/legal_info_screens.dart';
import 'package:sign_voice/features/profile/profile_screens.dart';
import 'package:sign_voice/features/rewards/reward_visual.dart';
import 'package:sign_voice/features/rewards/reward_hero_card.dart';
import 'package:sign_voice/features/speech/sign_sequence_panel.dart';
import 'package:sign_voice/features/speech/speech_screens.dart';
import 'package:sign_voice/features/learning/personal_word_form.dart';
import 'package:sign_voice/l10n/l10n.dart';
import 'package:sign_voice/l10n/localized_error.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/services/admin/admin_workspace_service.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/services/notifications/notification_service.dart';
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/services/user/user_data_service.dart';

import 'auth_fixtures.dart';
import 'sign_collections_test.dart' show CollectionsFixture;

class _Notifications extends NotificationService {
  _Notifications(super.state) : super(onOpen: (_) {});
  @override
  bool get supported => false;
}

class _Dictionary extends UserDataService {
  _Dictionary(this.status);
  final String status;
  @override
  Future<UserRecord> dictionaryEntry(String id) async => {
    '_id': id,
    'word': 'xin chào',
    'definition': 'Lời chào tiếng Việt',
    'videoUrl': '',
    'categoryId': {'name': 'Chào hỏi'},
    if (status != 'MISSING')
      'meaningEn': {
        'text': 'A greeting',
        'status': status,
        'source': 'EDITOR',
        'updatedAt': '2026-12-11T00:00:00Z',
      },
  };
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));
  test('English microphone recovery follows the platform', () {
    addTearDown(() => debugDefaultTargetPlatformOverride = null);
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
    expect(
      microphoneRecoveryMessage('quyền trang web', locale: 'en'),
      contains('Android Settings'),
    );
    debugDefaultTargetPlatformOverride = TargetPlatform.linux;
    final browserMessage = microphoneRecoveryMessage(
      'quyền trang web',
      locale: 'en',
    );
    expect(browserMessage, contains('browser or device settings'));
    expect(browserMessage, isNot(contains('Android')));
  });
  test('confirmation copy keeps distinct Vietnamese actions and questions', () {
    final vi = lookupAppLocalizations(const Locale('vi'));
    expect(vi.restDeleteCollection, 'Xóa bộ');
    expect(vi.restConfirmDeleteCollection, 'Xóa bộ sưu tập?');
    expect(vi.restDeletePersonalWord, 'Xóa từ riêng');
    expect(vi.restConfirmDeletePersonalWord, 'Xóa từ riêng?');
    expect(vi.restP0P1Days(1, 7), '1–7 ngày');
    expect(vi.restStreakProgressDays(1, 7), '1/7 ngày');
  });
  Future<void> render(
    WidgetTester tester,
    String locale,
    Widget child, {
    bool page = false,
    AppState? appState,
    LearningService? learning,
  }) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final state = appState ?? AppState();
    state.locale = Locale(locale);
    final auth = AuthProvider(authService: FakeAuthService());
    final notifications = _Notifications(state);
    addTearDown(() {
      notifications.dispose();
      auth.dispose();
      state.dispose();
    });
    await tester.pumpWidget(
      MultiProvider(
        providers: [
          ChangeNotifierProvider.value(value: auth),
          ChangeNotifierProvider<NotificationService>.value(
            value: notifications,
          ),
          Provider<LearningService>.value(
            value: learning ?? DemoLearningService(),
          ),
          Provider<AdminWorkspaceService>.value(value: DemoDictionaryService()),
        ],
        child: AppScope(
          state: state,
          child: MaterialApp(
            locale: Locale(locale),
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(context)
                  .copyWith(textScaler: TextScaler.linear(2)),
              child: child!,
            ),
            home: page
                ? child
                : Scaffold(body: SingleChildScrollView(child: child)),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  for (final locale in ['en', 'vi']) {
    final screens = <(String, Widget, String, String)>[
      ('home', const HomeScreen(), 'Home', 'Trang chủ'),
      ('auth', const AuthScreen(), 'Sign in', 'Đăng nhập'),
      (
        'appearance',
        const AppearanceScreen(),
        'Appearance & Accessibility',
        'Giao diện & Trợ năng',
      ),
      ('communication', const CommunicationHub(), 'Communicate', 'Giao tiếp'),
      ('profile', const AboutScreen(), 'About the app', 'Thông tin ứng dụng'),
      (
        'privacy',
        const PrivacyPolicyScreen(),
        'Privacy policy',
        'Chính sách quyền riêng tư',
      ),
      (
        'notifications',
        const NotificationsScreen(),
        'Notifications',
        'Thông báo',
      ),
      (
        'reminders',
        const StudyReminderScreen(),
        'Study reminders',
        'Lịch nhắc học',
      ),
      ('history', const HistoryScreen(), 'Conversations', 'Hội thoại'),
      (
        'dictionary',
        const DictionaryScreen(),
        'Sign dictionary',
        'Từ điển ký hiệu',
      ),
      (
        'personal word',
        PersonalWordForm(service: CollectionsFixture()),
        'Create personal word in collection',
        'Tạo từ riêng trong bộ',
      ),
      (
        'collections',
        const SignCollectionsScreen(),
        'Sign collections',
        'Bộ sưu tập ký hiệu',
      ),
      (
        'speech',
        const TranscriptScreen(),
        'Speech → Sign',
        'Giọng nói → Ký hiệu',
      ),
    ];
    for (final (name, child, en, vi) in screens) {
      testWidgets('$locale $name screen fits 390px at 200%', (tester) async {
        await render(
          tester,
          locale,
          child,
          page: true,
          learning: CollectionsFixture(),
        );
        expect(find.text(locale == 'en' ? en : vi), findsWidgets);
        expect(tester.takeException(), isNull);
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pumpAndSettle();
      });
    }
    testWidgets('$locale history filters preserve direction values', (
      tester,
    ) async {
      final state = AppState();
      state.history.addAll([
        Conversation(
          id: 'sign',
          content: 'Sign conversation',
          createdAt: DateTime.now(),
          direction: ConversationDirection.signToSpeech,
        ),
        Conversation(
          id: 'speech',
          content: 'Speech conversation',
          createdAt: DateTime.now(),
          direction: ConversationDirection.speechToText,
        ),
      ]);
      await render(
        tester,
        locale,
        const HistoryScreen(),
        page: true,
        appState: state,
      );
      await tester.tap(
        find.widgetWithText(ChoiceChip, locale == 'en' ? 'Signs' : 'Ký hiệu'),
      );
      await tester.pumpAndSettle();
      expect(find.text('Sign conversation'), findsOneWidget);
      expect(find.text('Speech conversation'), findsNothing);
      await tester.tap(
        find.widgetWithText(
          ChoiceChip,
          locale == 'en' ? 'Speech' : 'Giọng nói',
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Sign conversation'), findsNothing);
      expect(find.text('Speech conversation'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
    testWidgets('$locale reward actions fit at 200%', (tester) async {
      await render(
        tester,
        locale,
        const RewardHeroCard(
          grant: {
            '_id': 'reward',
            'kind': 'VOUCHER_CODE',
            'name': 'A reward',
            'tier': 'RARE',
          },
          busy: false,
        ),
      );
      expect(
        find.text(locale == 'en' ? 'Reveal voucher' : 'Xem mã ưu đãi'),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    });
    testWidgets('$locale sequence empty state fits at 200%', (tester) async {
      await render(
        tester,
        locale,
        const SignSequencePanel(text: '', showTriggerButton: false),
      );
      expect(
        find.text(
          locale == 'en'
              ? 'Speak or type Vietnamese, then tap “Translate” to see signs.'
              : 'Nói hoặc nhập văn bản rồi nhấn “Dịch” để xem ký hiệu.',
        ),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    });
    testWidgets('$locale errors hide unlocalized provider text', (
      tester,
    ) async {
      await render(
        tester,
        locale,
        Builder(
          builder: (context) => Text(
            localizedUserError(
              context,
              ApiException(
                code: 'NETWORK_ERROR',
                message: 'Mạng đang gián đoạn',
              ),
            ),
          ),
        ),
      );
      if (locale == 'en') {
        expect(find.text('Mạng đang gián đoạn'), findsNothing);
        expect(
          find.text(lookupAppLocalizations(const Locale('en')).networkError),
          findsOneWidget,
        );
      }
      expect(tester.takeException(), isNull);
    });
    for (final status in ['APPROVED', 'DRAFT', 'AI_DRAFT', 'MISSING']) {
      testWidgets('$locale dictionary meaning $status fits at 200%', (
        tester,
      ) async {
        await render(
          tester,
          locale,
          const SignDetailScreen(entryId: 'word'),
          page: true,
          appState: AppState(service: _Dictionary(status)),
        );
        if (locale == 'en') {
          expect(
            find.text('A greeting'),
            status == 'APPROVED' ? findsOneWidget : findsNothing,
          );
          expect(find.text('Lời chào tiếng Việt'), findsNothing);
          expect(
            find.text(
              lookupAppLocalizations(const Locale('en')).learnVslDisclaimer,
            ),
            findsOneWidget,
          );
        } else {
          expect(find.text('Lời chào tiếng Việt'), findsOneWidget);
        }
        expect(tester.takeException(), isNull);
      });
    }
    testWidgets('$locale communication controls fit at 200%', (tester) async {
      await render(
        tester,
        locale,
        CommunicationModeSwitch(
          active: CommunicationMode.signToSpeech,
          onChanged: (_) {},
        ),
      );
      expect(
        find.text(locale == 'en' ? 'Sign → Speech' : 'Ký hiệu → Giọng nói'),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    });
    testWidgets('$locale reward tier fits at 200%', (tester) async {
      await render(tester, locale, const RewardTierChip(tier: 'RARE'));
      expect(find.text(locale == 'en' ? 'Rare' : 'Hiếm'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }
}
