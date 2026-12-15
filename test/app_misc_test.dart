import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/features/auth/auth_screens.dart';
import 'package:sign_voice/features/classrooms/class_qr_scanner.dart';
import 'package:sign_voice/l10n/l10n.dart';
import 'package:sign_voice/l10n/localized_error.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/auth/auth_service.dart';

import 'auth_fixtures.dart';
import 'toast_fixtures.dart';

void main() {
  for (final locale in ['vi', 'en']) {
    for (final status in [401, 429, 0]) {
      testWidgets(
        '$locale login $status has its own message without session expiry',
        (tester) async {
          SharedPreferences.setMockInitialValues({});
          final store = MemoryTokenStore();
          var requests = 0;
          final api = ApiClient(
            tokenStorage: store,
            client: MockClient((request) async {
              if (request.url.path.endsWith('/oauth/providers')) {
                return http.Response(
                  jsonEncode({
                    'success': true,
                    'data': {'google': false},
                  }),
                  200,
                );
              }
              requests++;
              expect(request.url.path, '/api/v1/auth/login');
              expect(request.headers.containsKey('Authorization'), isFalse);
              if (status == 0) throw http.ClientException('offline');
              return http.Response(
                jsonEncode({
                  'error': {
                    'code': status == 401
                        ? 'AUTH_INVALID_CREDENTIALS'
                        : 'TOO_MANY_REQUESTS',
                    'message': 'fixture',
                  },
                }),
                status,
              );
            }),
          );
          final auth = AuthProvider(
            authService: AuthService(apiClient: api, tokenStorage: store),
          );
          await auth.initialize();
          final invalidations = api.sessionInvalidated.value;
          final state = AppState();
          addTearDown(api.dispose);
          addTearDown(auth.dispose);
          addTearDown(state.dispose);
          addTearDown(() async {
            await dismissTestToasts(tester);
            await tester.pumpWidget(const SizedBox.shrink());
          });
          await tester.pumpWidget(
            SignVoiceApp(initialScreen: 'S05', auth: auth, state: state),
          );
          await tester.pumpAndSettle();
          // Test both translations with the real presentation mapper.
          final context = tester.element(find.byType(AuthScreen));
          await tester.enterText(
            find.byType(TextFormField).at(0),
            'fixture@example.com',
          );
          await tester.enterText(
            find.byType(TextFormField).at(1),
            'Wrongpass1',
          );
          final login = find.widgetWithText(FilledButton, 'Đăng nhập');
          await tester.ensureVisible(login);
          await tester.tap(login);
          await tester.pumpAndSettle();
          final expected = status == 401
              ? context.l10n.invalidCredentials
              : status == 429
              ? context.l10n.rateLimited
              : context.l10n.networkError;
          expect(find.text(expected), findsWidgets);
          expect(find.text(context.l10n.sessionExpired), findsNothing);
          expect(api.sessionInvalidated.value, invalidations);
          expect(requests, 1);
          await tester.pumpWidget(
            MaterialApp(
              locale: Locale(locale),
              supportedLocales: AppLocalizations.supportedLocales,
              localizationsDelegates: AppLocalizations.localizationsDelegates,
              home: Builder(
                builder: (context) =>
                    Text(localizedError(context, auth.failure)),
              ),
            ),
          );
          await tester.pumpAndSettle();
          final copy = lookupAppLocalizations(Locale(locale));
          expect(
            find.text(
              status == 401
                  ? copy.invalidCredentials
                  : status == 429
                  ? copy.rateLimited
                  : copy.networkError,
            ),
            findsOneWidget,
          );
          await dismissTestToasts(tester);
          await tester.pumpWidget(const SizedBox.shrink());
        },
      );
    }
  }

  testWidgets(
    'intro is persisted before first display and skipped on relaunch after logout',
    (tester) async {
      SharedPreferences.setMockInitialValues({});
      final auth = AuthProvider(authService: FakeAuthService());
      await auth.initialize();
      final state = AppState();
      addTearDown(auth.dispose);
      addTearDown(state.dispose);
      Future<void> launch(int run) async {
        await tester.pumpWidget(
          SignVoiceApp(
            key: ValueKey(run),
            initialScreen: 'S01',
            auth: auth,
            state: state,
          ),
        );
        expect(find.byType(OnboardingScreen), findsNothing);
        await tester.pumpAndSettle();
      }

      await launch(1);
      expect(find.byType(OnboardingScreen), findsOneWidget);
      expect(
        (await SharedPreferences.getInstance()).getBool('signvoice.introSeen'),
        isTrue,
      );
      await tester.tap(find.text('Bỏ qua'));
      await tester.pumpAndSettle();
      expect(find.byType(AuthScreen), findsOneWidget);
      await auth.logout();
      await launch(2);
      expect(find.byType(OnboardingScreen), findsNothing);
      expect(find.byType(AuthScreen), findsOneWidget);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );

  test('QR accepts class codes and SignVoice joins; rejects other content', () {
    for (final input in [
      'ABCD-2345',
      'abcd2345',
      'https://signvoice.id.vn/app/lop-cua-toi?code=ABCD-2345',
      '/en/app/lop-cua-toi?code=ABCD-2345',
    ]) {
      expect(classCodeFromQr(input), isNotNull);
    }
    for (final input in [
      '',
      'https://evil.example/app/lop-cua-toi?code=ABCD-2345',
      'https://signvoice.id.vn/app/lop-cua-toi?code=A&code=B',
      'https://signvoice.id.vn/app/lop-cua-toi?code=%FF',
      'https://signvoice.id.vn/dang-nhap',
      'hello world',
    ]) {
      expect(classCodeFromQr(input), isNull);
    }
  });
}
