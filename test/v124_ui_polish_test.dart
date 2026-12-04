import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:sign_voice/services/notifications/study_reminder.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/features/home/today_review_card.dart';
import 'package:sign_voice/features/learning/learning_retention.dart';
import 'package:sign_voice/features/notifications/notification_screens.dart';
import 'package:sign_voice/screens/admin/scoring_reports_section.dart';
import 'package:sign_voice/services/admin/admin_workspace_service.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/notifications/notification_service.dart';
import 'package:sign_voice/services/user/user_data_service.dart';

import 'auth_fixtures.dart';
import 'home_review_card_test.dart' show HomeLearningService;
import 'v47_learning_performance_test.dart' show loadV47Fonts;

class _Device extends NotificationService {
  _Device(super.state) : super(onOpen: (_) {});
  @override
  bool get supported => false;
}

void main() {
  setUpAll(loadV47Fonts);
  for (final width in [1440, 1366, 390]) {
    for (final dark in [false, true]) {
      testWidgets('V124 actual screens fit $width dark=$dark', (tester) async {
        tester.view.physicalSize = Size(width.toDouble(), 900);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        SharedPreferences.setMockInitialValues({});
        final api = ApiClient(
          tokenStorage: MemoryTokenStore(),
          client: MockClient((request) async {
            final data = request.url.path.contains('scoring-reports')
                ? {
                    'items': [
                      {
                        'entryId': 'a' * 24,
                        'word': 'Bạn khỏe không?',
                        'count': 12,
                        'avgScore': .42,
                        'lastSeen': '2026-12-04T09:30:00Z',
                      },
                    ],
                    'total': 1,
                  }
                : {
                    'date': '2026-12-04',
                    'timeZone': 'Asia/Ho_Chi_Minh',
                    'weekly': {'unit': 'words', 'done': 12, 'target': 35},
                    'streak': {'days': 3},
                  };
            return http.Response(
              jsonEncode({'data': data}),
              200,
              headers: {'content-type': 'application/json; charset=utf-8'},
            );
          }),
        );
        final state = AppState(service: UserDataService(apiClient: api))
          ..bindAccount('a' * 24, asGuest: false)
          ..studyReminder = const StudyReminder(enabled: true);
        final device = _Device(state);
        addTearDown(device.dispose);
        addTearDown(state.dispose);
        final boundary = GlobalKey();
        Future<void> mount(Widget child) async {
          await tester.pumpWidget(
            RepaintBoundary(
              key: boundary,
              child: ChangeNotifierProvider<NotificationService>.value(
                value: device,
                child: AppScope(
                  state: state,
                  child: MaterialApp(
                    debugShowCheckedModeBanner: false,
                    locale: const Locale('vi'),
                    supportedLocales: const [Locale('vi')],
                    localizationsDelegates:
                        GlobalMaterialLocalizations.delegates,
                    theme: ThemeData(
                      brightness: dark ? Brightness.dark : Brightness.light,
                      fontFamily: 'Roboto',
                    ),
                    home: child,
                  ),
                ),
              ),
            ),
          );
          await tester.pumpAndSettle();
        }

        Future<void> capture(String name) async {
          expect(tester.takeException(), isNull, reason: name);
          if (!const bool.fromEnvironment('V124_CAPTURE')) return;
          await tester.runAsync(() async {
            final render =
                boundary.currentContext!.findRenderObject()!
                    as RenderRepaintBoundary;
            final image = await render.toImage();
            final bytes = await image.toByteData(
              format: ui.ImageByteFormat.png,
            );
            image.dispose();
            final file = File(
              'E:/WorkSpace/SignVoice/Image/V124-flutter-$name-$width-${dark ? 'dark' : 'light'}.png',
            );
            await file.parent.create(recursive: true);
            await file.writeAsBytes(bytes!.buffer.asUint8List());
          });
        }

        await mount(
          Scaffold(
            body: SingleChildScrollView(
              child: TodayReviewCard(service: HomeLearningService()),
            ),
          ),
        );
        expect(
          tester.getTopLeft(find.text('Mục tiêu tuần')).dy,
          lessThan(tester.getTopLeft(find.text('Ôn tập hôm nay')).dy),
        );
        expect(find.text('Asia/Ho_Chi_Minh'), findsNothing);
        expect(find.text('Sửa'), findsOneWidget);
        await capture('home');
        await mount(const StudyReminderScreen());
        expect(find.text('Giờ yên tĩnh:', findRichText: true), findsNothing);
        await tester.tap(find.text('Chi tiết').first);
        await tester.pumpAndSettle();
        expect(find.text(quietHoursCopy), findsOneWidget);
        await tester.tap(find.text('Chi tiết').first);
        await tester.pumpAndSettle();
        await capture('settings');
        await mount(
          const Scaffold(
            body: SingleChildScrollView(child: RetentionSettings()),
          ),
        );
        expect(find.text('Lưu mục tiêu tuần'), findsOneWidget);
        expect(find.text(weeklyMinutesCopy), findsNothing);
        await tester.tap(find.text('Chi tiết'));
        await tester.pumpAndSettle();
        expect(find.text(weeklyMinutesCopy), findsOneWidget);
        expect(find.text(retentionRules), findsOneWidget);
        await tester.tap(find.text('Chi tiết'));
        await tester.pumpAndSettle();
        await capture('weekly-settings');
        await mount(
          Scaffold(
            body: SingleChildScrollView(
              child: ScoringReportsSection(
                service: AdminWorkspaceService(apiClient: api),
              ),
            ),
          ),
        );
        expect(
          find.text('Trang 1/1 · 1 từ'),
          findsOneWidget,
          reason: tester
              .widgetList<Text>(find.byType(Text))
              .map((text) => text.data)
              .join(' | '),
        );
        await capture('admin');
        final auth = await authenticatedProvider();
        addTearDown(auth.dispose);
        await tester.pumpWidget(
          RepaintBoundary(
            key: boundary,
            child: SignVoiceApp(
              auth: auth,
              state: AppState()
                ..themeMode = dark ? ThemeMode.dark : ThemeMode.light,
              initialScreen: '/learn/topic/${DemoLearningService.topicId}',
              learningService: DemoLearningService()..enrolled = true,
              adminService: DemoDictionaryService(),
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(find.text('Học tiếp'), findsOneWidget);
        expect(
          tester.getSize(find.byKey(const ValueKey('learn-start'))).height,
          greaterThanOrEqualTo(44),
        );
        await capture('topic');
        await tester.pumpWidget(const SizedBox.shrink());
      });
    }
  }
}
