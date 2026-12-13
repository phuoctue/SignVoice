import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:provider/provider.dart';
import 'package:sign_voice/core/theme.dart';
import 'package:sign_voice/l10n/l10n.dart';
import 'package:sign_voice/features/auth/auth_screens.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/auth/auth_service.dart';

import 'auth_fixtures.dart';
import 'toast_fixtures.dart';

void main() {
  for (final language in ['vi', 'en']) {
    testWidgets(
      'login keeps email and Google after status failure at 360px and 200% ($language)',
      (tester) async {
        tester.view.physicalSize = const Size(360, 800);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        final semantics = tester.ensureSemantics();
        final copy = lookupAppLocalizations(Locale(language));
        final store = MemoryTokenStore();
        var requests = 0;
        final api = ApiClient(
          tokenStorage: store,
          client: MockClient((request) async {
            expect(request.url.path, '/api/v1/auth/oauth/providers');
            if (++requests == 1) throw http.ClientException('offline');
            return http.Response(
              '{"success":true,"data":{"google":true,"facebook":true}}',
              200,
            );
          }),
        );
        final auth = AuthProvider(
          authService: AuthService(apiClient: api, tokenStorage: store),
        );
        addTearDown(auth.dispose);
        addTearDown(api.dispose);
        await tester.pumpWidget(
          ChangeNotifierProvider.value(
            value: auth,
            child: MaterialApp(
              locale: Locale(language),
              localizationsDelegates: AppLocalizations.localizationsDelegates,
              supportedLocales: AppLocalizations.supportedLocales,
              theme: makeTheme(dark: true, highContrast: false),
              builder: (context, child) => MediaQuery(
                data: MediaQuery.of(context)
                    .copyWith(textScaler: const TextScaler.linear(2)),
                child: child!,
              ),
              home: const AuthScreen(),
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(find.byType(TextFormField), findsNWidgets(2));
        expect(find.text(copy.sessionExpired), findsNothing);
        expect(find.text(copy.oauthUnavailable), findsOneWidget);
        expect(copy.oauthUnavailable, isNot(contains('Facebook')));
        expect(find.textContaining('Facebook'), findsNothing);
        expect(find.text('Dùng thử không cần tài khoản'), findsNothing);
        expect(find.text('Try without an account'), findsNothing);
        final email = find.byType(TextFormField).first;
        await tester.tap(email);
        await tester.pumpAndSettle();
        expect(
          tester
              .widget<EditableText>(find.byType(EditableText).first)
              .focusNode
              .hasFocus,
          isTrue,
        );
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.pumpAndSettle();
        expect(
          tester
              .widget<EditableText>(find.byType(EditableText).at(1))
              .focusNode
              .hasFocus,
          isTrue,
        );
        FocusManager.instance.primaryFocus?.unfocus();
        final google = find.widgetWithText(FilledButton, copy.googleContinue);
        await tester.ensureVisible(google);
        await tester.pumpAndSettle();
        expect(
          tester.getSemantics(google),
          matchesSemantics(
            label: copy.googleContinue,
            isButton: true,
            hasEnabledState: true,
            isEnabled: true,
            isFocusable: true,
            hasTapAction: true,
            hasFocusAction: true,
          ),
        );
        final retry = find.text(copy.retryAuthMethods);
        await tester.ensureVisible(retry);
        await tester.tap(retry);
        await tester.pumpAndSettle();
        expect(requests, 2);
        expect(find.text(copy.oauthUnavailable), findsNothing);
        expect(google, findsOneWidget);
        expect(find.textContaining('Facebook'), findsNothing);
        expect(find.byKey(const ValueKey('auth-submit')), findsOneWidget);
        expect(auth.isAuthenticated, isFalse);
        expect(tester.takeException(), isNull);
        await tester.pumpWidget(const SizedBox.shrink());
        semantics.dispose();
      },
    );
  }
  for (final register in [false, true]) {
    testWidgets(
      'social providers are only available on login register=$register',
      (tester) async {
        final store = MemoryTokenStore();
        var providerRequests = 0;
        final api = ApiClient(
          tokenStorage: store,
          client: MockClient((request) async {
            expect(request.url.path, '/api/v1/auth/oauth/providers');
            providerRequests++;
            return http.Response(
              '{"success":true,"data":{"google":true}}',
              200,
            );
          }),
        );
        final auth = AuthProvider(
          authService: AuthService(apiClient: api, tokenStorage: store),
        );
        await tester.pumpWidget(
          ChangeNotifierProvider.value(
            value: auth,
            child: MaterialApp(home: AuthScreen(register: register)),
          ),
        );
        await tester.pumpAndSettle();
        expect(providerRequests, 1);
        if (register) {
          expect(find.text('Tiếp tục với Google'), findsNothing);
          expect(find.text('Tiếp tục với Facebook'), findsNothing);
          await tester.pumpWidget(const SizedBox.shrink());
          auth.dispose();
          api.dispose();
          return;
        }
        expect(find.text('Tiếp tục với Google'), findsOneWidget);
        expect(find.text('Tiếp tục với Facebook'), findsNothing);
        expect(auth.isAuthenticated, isFalse);
        await dismissTestToasts(tester);
        await tester.pumpWidget(const SizedBox.shrink());
        auth.dispose();
        api.dispose();
      },
    );
  }
  test(
    'wrong current password preserves real client session and allows retry',
    () async {
      final store = MemoryTokenStore();
      var changes = 0;
      final paths = <String>[];
      final api = ApiClient(
        tokenStorage: store,
        client: MockClient((request) async {
          paths.add(request.url.path);
          if (request.url.path.endsWith('/login')) {
            return http.Response(
              jsonEncode({
                'success': true,
                'data': {
                  'user': testUser().toJson(),
                  'tokens': {
                    'accessToken': 'valid-access',
                    'refreshToken': 'valid-refresh',
                  },
                },
              }),
              200,
              headers: {'content-type': 'application/json; charset=utf-8'},
            );
          }
          expect(request.url.path, '/api/v1/auth/change-password');
          expect(request.headers['Authorization'], 'Bearer valid-access');
          changes++;
          final body = jsonDecode(request.body) as Map<String, dynamic>;
          if (body['currentPassword'] == 'wrong') {
            return http.Response(
              jsonEncode({
                'success': false,
                'error': {
                  'code': 'VALIDATION_ERROR',
                  'message': 'Mật khẩu hiện tại không đúng.',
                },
              }),
              400,
              headers: {'content-type': 'application/json; charset=utf-8'},
            );
          }
          expect(body['currentPassword'], 'CurrentPassword123');
          return http.Response(
            '{"success":true,"data":{"message":"Password changed"}}',
            200,
          );
        }),
      );
      final auth = AuthProvider(
        authService: AuthService(apiClient: api, tokenStorage: store),
      );
      expect(
        await auth.login(
          email: 'user@example.com',
          password: 'CurrentPassword123',
        ),
        isTrue,
      );
      expect(
        await auth.changePassword(
          currentPassword: 'wrong',
          newPassword: 'NewPassword123',
        ),
        isFalse,
      );
      expect(auth.isAuthenticated, isTrue);
      expect(auth.user?.id, testUser().id);
      expect(auth.errorMessage, 'Mật khẩu hiện tại không đúng.');
      expect(store.accessToken, 'valid-access');
      expect(store.refreshToken, 'valid-refresh');
      expect(store.role, 'USER');
      expect(api.sessionInvalidated.value, 0);
      expect(changes, 1);
      expect(paths, isNot(contains('/api/v1/auth/refresh')));
      expect(
        await auth.changePassword(
          currentPassword: 'CurrentPassword123',
          newPassword: 'NewPassword123',
        ),
        isTrue,
      );
      expect(changes, 2);
      expect(auth.isAuthenticated, isFalse);
      expect(store.accessToken, isNull);
      expect(store.refreshToken, isNull);
      expect(api.sessionInvalidated.value, 1);
      auth.dispose();
      api.dispose();
    },
  );
  test(
    'OAuth completion bootstraps user and metadata without prior local login',
    () async {
      final store = MemoryTokenStore();
      final api = ApiClient(
        tokenStorage: store,
        client: MockClient((req) async {
          expect(req.method, 'POST');
          expect(req.url.path, '/api/v1/auth/oauth/complete');
          expect(req.headers['Authorization'], isNull);
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'user': testUser().toJson(),
                'tokens': {
                  'accessToken': 'oauth-access',
                  'refreshToken': 'oauth-refresh',
                },
              },
            }),
            200,
          );
        }),
      );
      final auth = AuthProvider(
        authService: AuthService(apiClient: api, tokenStorage: store),
      );
      expect(await auth.completeOAuth(), isTrue);
      expect(auth.isAuthenticated, isTrue);
      expect(store.role, 'USER');
      expect(store.accessToken, 'oauth-access');
      auth.dispose();
      api.dispose();
    },
  );
  test(
    'disabled providers are explicit and never synthesize a login',
    () async {
      final store = MemoryTokenStore();
      final api = ApiClient(
        tokenStorage: store,
        client: MockClient((req) async {
          expect(req.url.path, '/api/v1/auth/oauth/providers');
          return http.Response(
            '{"success":true,"data":{"google":false}}',
            200,
          );
        }),
      );
      final service = AuthService(apiClient: api, tokenStorage: store);
      expect(await service.oauthProviders(), {
        'google': false,
      });
      expect(store.accessToken, isNull);
      api.dispose();
    },
  );
}
