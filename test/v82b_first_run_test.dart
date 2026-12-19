import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/features/onboarding/first_run.dart';
import 'package:sign_voice/core/theme.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'dart:convert';

import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/models/user_model.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/auth/auth_service.dart';
import 'package:sign_voice/services/learning/learning_service.dart';

import 'auth_fixtures.dart';

void main() {
  setUpAll(() async {
    final icons = FontLoader('MaterialIcons');
    icons.addFont(rootBundle.load('fonts/MaterialIcons-Regular.otf'));
    await icons.load();
    final font = Platform.environment['V82B_FONT'];
    if (font != null) {
      final bytes = await File(font).readAsBytes();
      for (final family in ['V82B', 'Roboto']) {
        final loader = FontLoader(family);
        loader.addFont(Future.value(ByteData.sublistView(bytes)));
        await loader.load();
      }
    }
  });
  test(
    'V82B: registration, completion and reset are isolated per account',
    () async {
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      expect(needsFirstRun(prefs, 'old'), false);
      await markFirstRun('new');
      expect(needsFirstRun(prefs, 'new'), true);
      expect(needsFirstRun(prefs, 'old'), false);
      await prefs.setString(firstRunKey('new'), 'done');
      await markFirstRun('new');
      expect(needsFirstRun(prefs, 'new'), false);
      await prefs.setString(firstRunKey('new'), 'pending');
      expect(needsFirstRun(prefs, 'new'), true);
    },
  );
  test('V82B: confirmed registration schedules onboarding for the returned account', () async {
    SharedPreferences.setMockInitialValues({});
    final store = MemoryTokenStore();
    final api = ApiClient(
      tokenStorage: store,
      client: MockClient(
        (_) async => http.Response(
          jsonEncode({
            'success': true,
            'data': {'loginRequired': true, 'user': testUser().toJson()},
          }),
          201,
        ),
      ),
    );
    final service = AuthService(apiClient: api, tokenStorage: store);
    final user = await service.register(
      email: 'fixture@example.invalid',
      password: 'Fixture1234',
      displayName: 'Người học',
    );
    expect(needsFirstRun(await SharedPreferences.getInstance(), user.id), true);
    api.dispose();
  });
  testWidgets('V82B: explicit goal save, camera denial, tour and skip', (
    tester,
  ) async {
    var requests = 0, saves = 0, closes = 0;
    await tester.pumpWidget(
      MaterialApp(
        home: FirstRunDialog(
          saveGoal: (fresh, review) async {
            expect(fresh, 5);
            expect(review, 10);
            saves++;
          },
          requestCamera: () async {
            requests++;
            throw Exception('denied');
          },
          close: () async {
            closes++;
          },
        ),
      ),
    );
    expect(requests, 0);
    await tester.tap(find.text('Lưu và tiếp tục'));
    await tester.pumpAndSettle();
    expect(saves, 1);
    expect(requests, 0);
    await tester.tap(find.text('Cho phép camera'));
    await tester.pumpAndSettle();
    expect(requests, 1);
    expect(
      find.text(
        'Chưa mở được camera. Bạn vẫn có thể xem video mẫu và luyện tập không dùng camera.',
      ),
      findsOneWidget,
    );
    await tester.tap(find.text('Tiếp tục'));
    await tester.pumpAndSettle();
    expect(find.text('Nhận diện ký hiệu'), findsOneWidget);
    expect(
      find.byKey(const ValueKey('sign-recognition-guide-content')),
      findsOneWidget,
    );
    await tester.tap(find.text('Tiếp tục'));
    await tester.pumpAndSettle();
    expect(find.text('Bài học → Luyện tập'), findsOneWidget);
    await tester.tap(find.text('Bắt đầu học'));
    await tester.pumpAndSettle();
    expect(closes, 1);
  });
  testWidgets(
    'V82B: skip is available without requesting camera or saving goals',
    (tester) async {
      var closes = 0;
      await tester.pumpWidget(
        MaterialApp(
          home: FirstRunDialog(
            saveGoal: (_, _) async => fail('must not save'),
            requestCamera: () async => fail('must not request'),
            close: () async {
              closes++;
            },
          ),
        ),
      );
      await tester.tap(find.text('Bỏ qua hướng dẫn'));
      await tester.pumpAndSettle();
      expect(closes, 1);
    },
  );
  for (final dark in [false, true]) {
    testWidgets(
      'V82B: compact dialog at 200% text, semantics and screenshots dark=$dark',
      (tester) async {
        tester.view.physicalSize = const Size(390, 844);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        final semantics = tester.ensureSemantics();
        final key = GlobalKey();
        Future<void> capture(String step) async {
          final output = Platform.environment['V82B_SCREENSHOTS'];
          if (output == null) return;
          await tester.runAsync(() async {
            final boundary =
                key.currentContext!.findRenderObject() as RenderRepaintBoundary;
            final image = await boundary.toImage();
            final bytes = await image.toByteData(
              format: ui.ImageByteFormat.png,
            );
            await Directory(output).create(recursive: true);
            await File(
              '$output/V82B-flutter-$step-${dark ? 'dark' : 'light'}.png',
            ).writeAsBytes(bytes!.buffer.asUint8List());
            image.dispose();
          });
        }

        await tester.pumpWidget(
          RepaintBoundary(
            key: key,
            child: MaterialApp(
              debugShowCheckedModeBanner: false,
              theme: makeTheme(dark: dark, highContrast: false).copyWith(
                textTheme:
                    ThemeData(
                      brightness: dark ? Brightness.dark : Brightness.light,
                    ).textTheme.apply(
                      fontFamily: Platform.environment['V82B_FONT'] == null
                          ? null
                          : 'V82B',
                    ),
              ),
              builder: (context, child) => MediaQuery(
                data: MediaQuery.of(context).copyWith(
                  textScaler: const TextScaler.linear(2),
                  disableAnimations: true,
                ),
                child: child!,
              ),
              home: FirstRunDialog(
                saveGoal: (_, _) async {},
                requestCamera: () async {},
                close: () async {},
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        expect(
          find.bySemanticsLabel(RegExp('Chọn mục tiêu mỗi ngày')),
          findsWidgets,
        );
        await capture('goal-200pct');
        await tester.ensureVisible(find.text('Bỏ qua bước này'));
        await tester.tap(find.text('Bỏ qua bước này'));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        await capture('camera-200pct');
        await tester.ensureVisible(find.text('Tiếp tục'));
        await tester.tap(find.text('Tiếp tục'));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        expect(
          find.byKey(const ValueKey('sign-recognition-guide-content')),
          findsOneWidget,
        );
        await capture('sign-200pct');
        await tester.ensureVisible(find.text('Tiếp tục'));
        await tester.tap(find.text('Tiếp tục'));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        await capture('tour-200pct');
        expect(
          tester
              .getSize(find.widgetWithText(FilledButton, 'Bắt đầu học'))
              .height,
          greaterThanOrEqualTo(48),
        );
        semantics.dispose();
      },
    );
  }
  testWidgets(
    'A3: 360dp at 1.5x text scale shows goal estimates, Gợi ý tag, rewards ladder and back navigation',
    (tester) async {
      tester.view.physicalSize = const Size(360, 780);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      int? savedFresh, savedReview;

      await tester.pumpWidget(
        MaterialApp(
          theme: makeTheme(dark: true, highContrast: false),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context).copyWith(
              textScaler: const TextScaler.linear(1.5),
            ),
            child: child!,
          ),
          home: FirstRunDialog(
            saveGoal: (fresh, review) async {
              savedFresh = fresh;
              savedReview = review;
            },
            requestCamera: () async {},
            close: () async {},
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.text('3 từ mới · 5 lượt ôn từ/câu'), findsOneWidget);
      expect(find.text('Khoảng 5 phút/ngày'), findsOneWidget);
      expect(find.text('Gợi ý'), findsOneWidget);

      await tester.ensureVisible(find.text('3 từ mới · 5 lượt ôn từ/câu'));
      await tester.tap(find.text('3 từ mới · 5 lượt ôn từ/câu'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Lưu và tiếp tục'));
      await tester.tap(find.text('Lưu và tiếp tục'));
      await tester.pumpAndSettle();
      expect(savedFresh, 3);
      expect(savedReview, 5);
      expect(find.text('Làm quen với camera'), findsOneWidget);

      await tester.ensureVisible(find.text('Quay lại'));
      await tester.tap(find.text('Quay lại'));
      await tester.pumpAndSettle();
      expect(find.text('Chọn mục tiêu mỗi ngày'), findsOneWidget);

      await tester.ensureVisible(find.text('Bỏ qua bước này'));
      await tester.tap(find.text('Bỏ qua bước này'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Tiếp tục'));
      await tester.tap(find.text('Tiếp tục'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.text('Nhận diện ký hiệu'), findsOneWidget);
      await tester.ensureVisible(find.text('Tiếp tục'));
      await tester.tap(find.text('Tiếp tục'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.text('Phần thưởng khi học'), findsOneWidget);
      expect(find.text('3 ngày liên tiếp'), findsOneWidget);
      expect(find.text('1 năm · 365 ngày'), findsOneWidget);
      expect(find.textContaining('Mầm xanh'), findsNothing);
      expect(find.textContaining('Tuần 1'), findsNothing);
    },
  );

  test('N1: pickStarterTopicRecord prefers unenrolled published topic with words', () {
    expect(pickStarterTopicRecord(const []), isNull);
    expect(
      pickStarterTopicRecord(const [
        {'_id': 'empty', 'name': 'Trống', 'wordCount': 0, 'enrolled': false},
      ]),
      isNull,
    );
    final chosen = pickStarterTopicRecord(const [
      {'_id': 'empty', 'name': 'Trống', 'wordCount': 0, 'enrolled': false},
      {'_id': 'done', 'name': 'Đã học', 'wordCount': 12, 'enrolled': true},
      {'_id': 'starter', 'name': 'Chào hỏi', 'wordCount': 10, 'enrolled': false},
    ]);
    expect(chosen, isNotNull);
    expect(chosen!.id, 'starter');
    expect(chosen.name, 'Chào hỏi');
    expect(chosen.wordCount, 10);
  });

  testWidgets(
    'N1: email 0-enrollment tour completes to /learn and skip shows next-action CTA; account switch clears state',
    (tester) async {
      final emailUser = _fixtureUser('email-new-1', AccountType.local);
      final otherUser = _fixtureUser(
        'other-returning-2',
        AccountType.local,
        email: 'other@example.invalid',
      );
      SharedPreferences.setMockInitialValues({
        firstRunKey(emailUser.id): 'pending',
        firstRunKey(otherUser.id): 'done',
      });
      final auth = AuthProvider(
        authService: FakeAuthService(restoredUser: emailUser),
      );
      await auth.initialize();
      addTearDown(auth.dispose);

      final learning = _ZeroEnrollmentLearningService();
      await tester.pumpWidget(
        SignVoiceApp(
          initialScreen: 'S08',
          state: AppState(),
          auth: auth,
          learningService: learning,
        ),
      );
      await tester.pumpAndSettle();

      // Pending email account opens the tour automatically.
      expect(find.text('Chọn mục tiêu mỗi ngày'), findsOneWidget);
      await tester.tap(find.text('Bỏ qua hướng dẫn'));
      await tester.pumpAndSettle();

      // Closing by skip shows a clear next-action banner on Home.
      expect(
        find.byKey(const ValueKey('home-first-run-next-action')),
        findsOneWidget,
      );
      expect(find.text('Chọn bài học đầu tiên'), findsOneWidget);

      // Account switch immediately clears the previous account's post-tour banner.
      await auth.logout();
      final authB = AuthProvider(
        authService: FakeAuthService(restoredUser: otherUser),
      );
      await authB.initialize();
      addTearDown(authB.dispose);
      await tester.pumpWidget(
        SignVoiceApp(
          initialScreen: 'S08',
          state: AppState(),
          auth: authB,
          learningService: learning,
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Chọn mục tiêu mỗi ngày'), findsNothing);
      expect(
        find.byKey(const ValueKey('home-first-run-next-action')),
        findsNothing,
      );
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );

  testWidgets(
    'N1: OAuth 0-enrollment reaches published lesson in <=3 taps without forced tour, and storage-blocked manual tour works',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final oauthUser = _fixtureUser(
        'oauth-new-1',
        AccountType.google,
        email: 'oauth@example.invalid',
      );
      SharedPreferences.setMockInitialValues({});
      final auth = AuthProvider(
        authService: FakeAuthService(restoredUser: oauthUser),
      );
      await auth.initialize();
      addTearDown(auth.dispose);

      final learning = _ZeroEnrollmentLearningService();
      final key = GlobalKey();
      await tester.pumpWidget(
        RepaintBoundary(
          key: key,
          child: SignVoiceApp(
            initialScreen: 'S08',
            state: AppState(),
            auth: auth,
            learningService: learning,
          ),
        ),
      );
      await tester.pumpAndSettle();

      // OAuth user is NOT forced into a modal tour.
      expect(find.text('Chọn mục tiêu mỗi ngày'), findsNothing);
      // Empty 'Ôn hôm nay' review queue card is hidden for 0-enrollment learners so start card is first.
      expect(find.byKey(const ValueKey('today-queue-card')), findsNothing);
      // Direct starter CTA on Home is immediately visible for 0 enrollments.
      expect(
        find.byKey(const ValueKey('home-first-lesson-direct')),
        findsOneWidget,
      );
      expect(find.textContaining('Học ngay: Chào hỏi'), findsOneWidget);
      expect(find.text('Thống kê & mục tiêu'), findsNothing);
      expect(find.byTooltip('Từ điển'), findsOneWidget);

      final output = Platform.environment['W1_SCREENSHOTS'];
      if (output != null) {
        await tester.runAsync(() async {
          final boundary =
              key.currentContext!.findRenderObject() as RenderRepaintBoundary;
          final image = await boundary.toImage();
          final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
          await Directory(output).create(recursive: true);
          await File('$output/W1-flutter-home-oauth-light.png')
              .writeAsBytes(bytes!.buffer.asUint8List());
          image.dispose();
        });
      }

      // Tap 1: open starter topic directly from Home.
      await tester.ensureVisible(
        find.byKey(const ValueKey('home-first-lesson-direct')),
      );
      await tester.tap(find.byKey(const ValueKey('home-first-lesson-direct')));
      await tester.pumpAndSettle();

      // Tap 2: start the published lesson (no camera required).
      expect(find.text('Chào hỏi'), findsWidgets);
      expect(find.text('Bắt đầu học'), findsWidgets);
      await tester.ensureVisible(find.text('Bắt đầu học').first);
      await tester.tap(find.text('Bắt đầu học').first);
      await tester.pumpAndSettle();
      expect(learning.enrolled, true);

      // Storage-blocked manual openFirstRun still opens, completes, and runs next action.
      var startedNext = 0;
      await tester.pumpWidget(
        MultiProvider(
          providers: [
            ChangeNotifierProvider<AuthProvider>.value(value: auth),
            Provider<LearningService>.value(value: learning),
          ],
          child: MaterialApp(
            home: Scaffold(
              body: Builder(
                builder: (context) => ElevatedButton(
                  onPressed: () => openFirstRun(
                    context,
                    automatic: false,
                    loadPrefs: () async => throw StateError('storage blocked'),
                    onStartFirstLesson: () => startedNext++,
                  ),
                  child: const Text('Open Guide'),
                ),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('Open Guide'));
      await tester.pumpAndSettle();
      expect(find.text('Chọn mục tiêu mỗi ngày'), findsOneWidget);
      await tester.tap(find.text('Bỏ qua bước này'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Tiếp tục'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Tiếp tục'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Bắt đầu học'));
      await tester.pumpAndSettle();
      expect(startedNext, 1);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );

  testWidgets(
    'N1: completing email tour navigates to LearningHub with starter CTA and captures W1 Flutter screenshots',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final emailUser = _fixtureUser('email-complete-1', AccountType.local);
      SharedPreferences.setMockInitialValues({
        firstRunKey(emailUser.id): 'pending',
      });
      final auth = AuthProvider(
        authService: FakeAuthService(restoredUser: emailUser),
      );
      await auth.initialize();
      addTearDown(auth.dispose);

      final learning = _ZeroEnrollmentLearningService();
      final key = GlobalKey();
      Future<void> capture(String name) async {
        final output = Platform.environment['W1_SCREENSHOTS'];
        if (output == null) return;
        await tester.runAsync(() async {
          final boundary =
              key.currentContext!.findRenderObject() as RenderRepaintBoundary;
          final image = await boundary.toImage();
          final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
          await Directory(output).create(recursive: true);
          await File('$output/W1-flutter-$name.png')
              .writeAsBytes(bytes!.buffer.asUint8List());
          image.dispose();
        });
      }

      await tester.pumpWidget(
        RepaintBoundary(
          key: key,
          child: SignVoiceApp(
            initialScreen: 'S08',
            state: AppState(),
            auth: auth,
            learningService: learning,
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Chọn mục tiêu mỗi ngày'), findsOneWidget);
      await tester.tap(find.text('Bỏ qua bước này'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Tiếp tục'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Tiếp tục'));
      await tester.pumpAndSettle();
      await capture('tour-step3-light');

      // Completing the tour navigates directly to LearningHub with starter CTA.
      await tester.tap(
        find.descendant(
          of: find.byType(FirstRunDialog),
          matching: find.text('Bắt đầu học'),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('hub-first-lesson-cta')), findsOneWidget);
      await capture('hub-starter-light');
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );

  testWidgets(
    'N1: Flutter Home 0-enrollment at 390px and 200% text shows start card first and wraps shortcut tiles cleanly',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final oauthUser = _fixtureUser(
        'oauth-200pct-1',
        AccountType.google,
        email: 'oauth200@example.invalid',
      );
      SharedPreferences.setMockInitialValues({});
      final auth = AuthProvider(
        authService: FakeAuthService(restoredUser: oauthUser),
      );
      await auth.initialize();
      addTearDown(auth.dispose);

      final learning = _ZeroEnrollmentLearningService();
      final key = GlobalKey();
      await tester.pumpWidget(
        RepaintBoundary(
          key: key,
          child: MediaQuery(
            data: const MediaQueryData(
              size: Size(390, 844),
              textScaler: TextScaler.linear(2),
              disableAnimations: true,
            ),
            child: SignVoiceApp(
              initialScreen: 'S08',
              state: AppState(),
              auth: auth,
              learningService: learning,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.byKey(const ValueKey('today-queue-card')), findsNothing);
      expect(find.text('Bắt đầu học'), findsOneWidget);
      expect(find.text('Thống kê & mục tiêu'), findsNothing);
      expect(find.byTooltip('Từ điển'), findsOneWidget);

      final output = Platform.environment['W1_SCREENSHOTS'];
      if (output != null) {
        await tester.runAsync(() async {
          final boundary =
              key.currentContext!.findRenderObject() as RenderRepaintBoundary;
          final image = await boundary.toImage();
          final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
          await Directory(output).create(recursive: true);
          await File('$output/W1-flutter-home-oauth-200pct.png')
              .writeAsBytes(bytes!.buffer.asUint8List());
          image.dispose();
        });
      }
      await tester.ensureVisible(find.text('Hôm nay'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );
}

UserModel _fixtureUser(
  String id,
  AccountType type, {
  String email = 'fixture@example.invalid',
}) => UserModel(
  id: id,
  email: email,
  displayName: 'Người học',
  accountType: type,
  role: UserRole.user,
  status: AccountStatus.active,
  isGuest: false,
  createdAt: DateTime(2026),
  updatedAt: DateTime(2026),
);

class _ZeroEnrollmentLearningService extends DemoLearningService {
  @override
  Future<LearningPage> progress({int page = 1, String stage = 'ALL'}) async =>
      LearningPage(
        total: 0,
        summary: {
          'total': 0,
          'learning': 0,
          'remembered': 0,
          'review': 0,
          'sentenceReview': 0,
        },
        items: [],
      );
}
