import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/models/user_model.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/services/api/api_exception.dart';

import 'auth_fixtures.dart';
import 'toast_fixtures.dart';

class RejectedAuthService extends FakeAuthService {
  String code = 'AUTH_INVALID_CREDENTIALS';
  @override
  Future<UserModel> login({
    required String email,
    required String password,
  }) async {
    throw ApiException(
      message: 'Private provider detail https://internal.invalid',
      code: code,
      statusCode: 400,
    );
  }
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets(
    'English auth translates API codes and hides unknown provider details',
    (tester) async {
      final service = RejectedAuthService();
      final auth = AuthProvider(authService: service);
      await auth.initialize();
      final state = AppState();
      await state.setLocale(const Locale('en'));
      await tester.pumpWidget(
        SignVoiceApp(state: state, auth: auth, initialScreen: 'S05'),
      );
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextFormField).at(0), 'a@example.com');
      await tester.enterText(find.byType(TextFormField).at(1), 'Password1');
      final submit = find.byKey(const ValueKey('auth-submit'));
      await tester.ensureVisible(submit);
      await tester.tap(submit);
      await tester.pumpAndSettle();
      expect(find.text('Incorrect email or password.'), findsOneWidget);
      expect(find.textContaining('internal.invalid'), findsNothing);
      await dismissTestToasts(tester);
      service.code = 'UNKNOWN_PROVIDER_CODE';
      await tester.tap(submit);
      await tester.pumpAndSettle();
      expect(
        find.text('Unable to complete your request. Please try again.'),
        findsOneWidget,
      );
      expect(find.textContaining('internal.invalid'), findsNothing);
      await dismissTestToasts(tester);
      await tester.pumpWidget(const SizedBox());
      state.dispose();
      auth.dispose();
    },
  );

  testWidgets(
    'English profile shell exposes translated navigation and settings',
    (tester) async {
      final auth = await authenticatedProvider();
      final state = AppState();
      await state.setLocale(const Locale('en'));
      await tester.pumpWidget(
        SignVoiceApp(state: state, auth: auth, initialScreen: 'S25'),
      );
      await tester.pumpAndSettle();
      expect(find.text('Home'), findsOneWidget);
      expect(find.text('Learning'), findsOneWidget);
      expect(find.text('History'), findsOneWidget);
      expect(find.text('Voice settings'), findsOneWidget);
      expect(find.text('Classes'), findsOneWidget);
      expect(find.text('Offline learning'), findsNothing);
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox());
      state.dispose();
      auth.dispose();
    },
  );

  testWidgets(
    'English auth validates locally and switches live to Vietnamese',
    (tester) async {
      final auth = await authenticatedProvider();
      final state = AppState();
      await state.setLocale(const Locale('en'));
      await tester.pumpWidget(
        SignVoiceApp(state: state, auth: auth, initialScreen: 'S05'),
      );
      await tester.pumpAndSettle();
      expect(find.text('Sign in to SignVoice'), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey('auth-submit')));
      await tester.pumpAndSettle();
      expect(find.text('Enter your email.'), findsOneWidget);
      await state.setLocale(const Locale('vi'));
      await tester.pumpAndSettle();
      expect(find.text('Đăng nhập SignVoice'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
      state.dispose();
      auth.dispose();
    },
  );

  testWidgets(
    'settings language selector updates shell at 200 percent without overflow',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final auth = await authenticatedProvider();
      final state = AppState();
      await tester.pumpWidget(
        SignVoiceApp(state: state, auth: auth, initialScreen: 'S28'),
      );
      await tester.pumpAndSettle();
      state.update(() => state.fontScale = 2);
      await tester.pumpAndSettle();
      await tester.tap(find.text('English'));
      await tester.pumpAndSettle();
      expect(state.locale, const Locale('en'));
      expect(find.text('Appearance & Accessibility'), findsOneWidget);
      expect(tester.takeException(), isNull);
      await tester.tap(find.text('Tiếng Việt'));
      await tester.pumpAndSettle();
      expect(state.locale, const Locale('vi'));
      await tester.pumpWidget(const SizedBox());
      state.dispose();
      auth.dispose();
    },
  );
}
