import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/features/profile/permanent_account_deletion.dart';
import 'package:sign_voice/features/rewards/rewards_screen.dart';
import 'package:sign_voice/widgets/content_report_button.dart';
import 'package:sign_voice/services/sign_ai/speech_input.dart';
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
      microphoneRecoveryMessage(
        'Changed copy',
        errorCode: SpeechInputError.permission,
        locale: 'en',
      ),
      contains('Android Settings'),
    );
    debugDefaultTargetPlatformOverride = TargetPlatform.linux;
    final browserMessage = microphoneRecoveryMessage(
      'Changed copy',
      errorCode: SpeechInputError.permission,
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
    bool signedIn = false,
  }) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final state = appState ?? AppState();
    state.locale = Locale(locale);
    final auth = signedIn
        ? await authenticatedProvider()
        : AuthProvider(authService: FakeAuthService());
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
    Future<void> tapVisible(WidgetTester tester, Finder target) async {
      await tester.ensureVisible(target);
      await tester.pumpAndSettle();
      await tester.tap(target);
      await tester.pumpAndSettle();
    }

    testWidgets('$locale permanent deletion form fits and validates at 200%', (
      tester,
    ) async {
      final copy = lookupAppLocalizations(Locale(locale));
      var submitted = false;
      await render(
        tester,
        locale,
        Builder(
          builder: (context) => TextButton(
            onPressed: () => showDialog<void>(
              context: context,
              builder: (_) => PermanentDeletionDialog(
                local: true,
                submit: (_) async => submitted = true,
              ),
            ),
            child: const Text('Open deletion'),
          ),
        ),
      );
      await tapVisible(tester, find.text('Open deletion'));
      expect(
        tester
            .widget<FilledButton>(
              find.widgetWithText(
                FilledButton,
                copy.restRequestDeletionAfter7Days,
              ),
            )
            .onPressed,
        isNull,
      );
      await tester.enterText(find.byType(TextField).last, 'XÓA');
      await tapVisible(tester, find.text(copy.restRequestDeletionAfter7Days));
      expect(
        find.text(copy.restPleaseEnterYourCurrentPassword),
        findsOneWidget,
      );
      expect(submitted, isFalse);
      await tapVisible(tester, find.text(copy.cancel));
      expect(find.byType(AlertDialog), findsNothing);
      expect(tester.takeException(), isNull);
    });
    testWidgets('$locale Terms dialog and data deletion guide fit at 200%', (
      tester,
    ) async {
      final copy = lookupAppLocalizations(Locale(locale));
      await render(tester, locale, const AboutScreen(), page: true);
      await tapVisible(tester, find.text(copy.restTermsOfUse));
      expect(find.byType(AlertDialog), findsOneWidget);
      await tapVisible(tester, find.text(copy.learnClose));
      expect(find.byType(AlertDialog), findsNothing);
      expect(tester.takeException(), isNull);
      await render(tester, locale, const DataDeletionGuideScreen(), page: true);
      expect(find.text(copy.restDataDeletionInstructions), findsWidgets);
      expect(tester.takeException(), isNull);
    });
    testWidgets('$locale content report button and form fit at 200%', (
      tester,
    ) async {
      final copy = lookupAppLocalizations(Locale(locale));
      await render(
        tester,
        locale,
        const ContentReportButton(entryId: 'aaaaaaaaaaaaaaaaaaaaaaaa'),
      );
      await tapVisible(tester, find.text(copy.restReportContent));
      await tapVisible(tester, find.byType(DropdownButtonFormField<String>));
      await tapVisible(tester, find.text(copy.restOtherReason).last);
      await tapVisible(tester, find.text(copy.restSubmitReport));
      expect(find.text(copy.restPleaseEnterADescription), findsOneWidget);
      await tapVisible(tester, find.text(copy.cancel));
      expect(find.byType(AlertDialog), findsNothing);
      expect(tester.takeException(), isNull);
    });
    testWidgets('$locale collection delete and share dialogs fit at 200%', (
      tester,
    ) async {
      final copy = lookupAppLocalizations(Locale(locale));
      final service = CollectionsFixture();
      await render(
        tester,
        locale,
        const SignCollectionScreen(id: CollectionsFixture.id),
        page: true,
        signedIn: true,
        learning: service,
      );
      await tapVisible(tester, find.byTooltip(copy.restManageCollection));
      await tapVisible(tester, find.text(copy.restDeleteCollection));
      expect(find.text(copy.restConfirmDeleteCollection), findsOneWidget);
      await tapVisible(tester, find.text(copy.learnKeep));
      expect(service.collections, hasLength(1));
      await tapVisible(tester, find.byTooltip(copy.restManageCollection));
      await tapVisible(tester, find.text(copy.restShareCollection));
      expect(find.byType(AlertDialog), findsOneWidget);
      await tapVisible(tester, find.text(copy.learnClose));
      expect(find.byType(AlertDialog), findsNothing);
      expect(tester.takeException(), isNull);
    });
    testWidgets('$locale collection import and report dialogs fit at 200%', (
      tester,
    ) async {
      final copy = lookupAppLocalizations(Locale(locale));
      final service = CollectionsFixture();
      await render(
        tester,
        locale,
        const SignCollectionsScreen(),
        page: true,
        signedIn: true,
        learning: service,
      );
      await tapVisible(tester, find.text(copy.restIHaveACodeOrLink));
      expect(find.byType(Dialog), findsOneWidget);
      await tester.enterText(find.byType(TextFormField), 'abc');
      await tester.pumpAndSettle();
      await tapVisible(tester, find.byIcon(Icons.close).last);
      expect(service.imports, 0);
      expect(tester.takeException(), isNull);
      await render(
        tester,
        locale,
        const SharedSignCollectionScreen(code: CollectionsFixture.code),
        page: true,
        signedIn: true,
        learning: service,
      );
      await tapVisible(tester, find.byTooltip(copy.restReportCollection));
      await tapVisible(tester, find.text(copy.restSubmitReport));
      expect(find.text(copy.restChooseAnIssueToReview), findsOneWidget);
      await tapVisible(tester, find.text(copy.cancel));
      expect(find.byType(AlertDialog), findsNothing);
      expect(tester.takeException(), isNull);
    });
    testWidgets(
      '$locale rewards screen with earned and upcoming rewards fits at 200%',
      (tester) async {
        final api = ApiClient(
          tokenStorage: MemoryTokenStore(),
          client: MockClient(
            (request) async => http.Response(
              jsonEncode({
                'data': {
                  'enabled': true,
                  'streakDays': 2,
                  'next': {'name': 'Next reward', 'threshold': 3},
                  'catalog': [
                    {
                      'name': 'Next reward',
                      'kind': 'BADGE',
                      'criteria': {'type': 'STREAK_DAYS', 'threshold': 3},
                    },
                  ],
                  'grants': [
                    {
                      '_id': 'g',
                      'name': 'Earned reward',
                      'kind': 'BADGE',
                      'tier': 'RARE',
                      'seenAt': 'seen',
                    },
                  ],
                },
              }),
              200,
            ),
          ),
        );
        addTearDown(api.dispose);
        final state = AppState(service: UserDataService(apiClient: api))
          ..bindAccount('qa', asGuest: false);
        await render(
          tester,
          locale,
          const RewardsScreen(),
          page: true,
          signedIn: true,
          appState: state,
        );
        expect(find.byType(RewardsView), findsOneWidget);
        expect(find.text('Earned reward'), findsOneWidget);
        expect(tester.takeException(), isNull);
      },
    );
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
