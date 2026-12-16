import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
// ignore: depend_on_referenced_packages
import 'package:shared_preferences_platform_interface/shared_preferences_platform_interface.dart';
import 'package:sign_voice/features/auth/auth_screens.dart';
import 'package:sign_voice/l10n/l10n.dart';
import 'package:sign_voice/providers/auth_provider.dart';

import 'auth_fixtures.dart';

class IntroStorage extends InMemorySharedPreferencesStore {
  IntroStorage(this.failure, {bool seen = false})
    : super.withData({'flutter.signvoice.introSeen': seen});

  final String failure;
  final pendingRead = Completer<Map<String, Object>>();
  final pendingWrite = Completer<bool>();
  int writes = 0;

  @override
  Future<Map<String, Object>> getAll() async {
    if (failure == 'read') throw StateError('storage unavailable');
    if (failure == 'pending read') return pendingRead.future;
    return super.getAll();
  }

  @override
  Future<bool> setValue(String valueType, String key, Object value) async {
    writes++;
    if (failure == 'write') throw StateError('storage unavailable');
    if (failure == 'false write') return false;
    if (failure == 'pending write') return pendingWrite.future;
    return super.setValue(valueType, key, value);
  }
}

void main() {
  for (final failure in ['pending read', 'pending write']) {
    testWidgets('disposing splash cancels intro deadline during $failure', (
      tester,
    ) async {
      final auth = AuthProvider(authService: FakeAuthService());
      addTearDown(auth.dispose);
      SharedPreferences.resetStatic();
      final storage = IntroStorage(failure);
      final previous = SharedPreferencesStorePlatform.instance;
      SharedPreferencesStorePlatform.instance = storage;
      addTearDown(() {
        SharedPreferences.resetStatic();
        SharedPreferencesStorePlatform.instance = previous;
      });
      await tester.pumpWidget(
        ChangeNotifierProvider.value(
          value: auth,
          child: MaterialApp(
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            home: const SplashScreen(),
          ),
        ),
      );
      await tester.pump();
      expect(storage.writes, failure == 'pending write' ? 1 : 0);
      await tester.pumpWidget(const SizedBox.shrink());
      // Leave storage pending: test teardown must find no live deadline timer.
    });
  }

  for (final failure in ['pending read', 'pending write']) {
    testWidgets('ready session does not wait for intro $failure', (tester) async {
      final auth = await authenticatedProvider();
      addTearDown(auth.dispose);
      SharedPreferences.resetStatic();
      final storage = IntroStorage(failure);
      final previous = SharedPreferencesStorePlatform.instance;
      SharedPreferencesStorePlatform.instance = storage;
      addTearDown(() async {
        await tester.pumpWidget(const SizedBox.shrink());
        if (!storage.pendingRead.isCompleted) storage.pendingRead.complete({});
        if (!storage.pendingWrite.isCompleted) {
          storage.pendingWrite.complete(true);
        }
        await tester.pump();
        SharedPreferences.resetStatic();
        SharedPreferencesStorePlatform.instance = previous;
      });
      await tester.pumpWidget(
        ChangeNotifierProvider.value(
          value: auth,
          child: MaterialApp(
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            home: const SplashScreen(),
            routes: {'S08': (_) => const Scaffold(body: Text('home'))},
          ),
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 350));
      expect(find.text('home'), findsOneWidget);
      await tester.pumpAndSettle();
      expect(find.byType(SplashScreen), findsNothing);
      storage.pendingRead.complete({});
      storage.pendingWrite.complete(true);
      await tester.pump();
    });
  }

  for (final failure in [
    'read',
    'write',
    'false write',
    'pending read',
    'pending write',
  ]) {
    testWidgets('splash fails open on $failure', (tester) async {
      final auth = AuthProvider(authService: FakeAuthService());
      await auth.initialize();
      addTearDown(auth.dispose);
      SharedPreferences.resetStatic();
      final storage = IntroStorage(failure);
      final previous = SharedPreferencesStorePlatform.instance;
      SharedPreferencesStorePlatform.instance = storage;
      addTearDown(() {
        SharedPreferences.resetStatic();
        SharedPreferencesStorePlatform.instance = previous;
      });

      await tester.pumpWidget(
        ChangeNotifierProvider.value(
          value: auth,
          child: MaterialApp(
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            home: const SplashScreen(),
            routes: {
              'S02': (_) => const Scaffold(body: Text('intro')),
              'S05': (_) => const Scaffold(body: Text('login')),
            },
          ),
        ),
      );
      await tester.pump(const Duration(seconds: 5));
      for (var i = 0; i < 4; i++) {
        await tester.pump(const Duration(milliseconds: 500));
      }
      expect(tester.takeException(), isNull);
      expect(find.byType(SplashScreen), findsNothing);
      expect(find.text('login'), findsOneWidget);
      await tester.pumpWidget(const SizedBox.shrink());
      if (!storage.pendingRead.isCompleted) storage.pendingRead.complete({});
      if (!storage.pendingWrite.isCompleted) {
        storage.pendingWrite.complete(true);
      }
      await tester.pump();
    });
  }

  testWidgets('returning installation skips redundant preference writes', (
    tester,
  ) async {
    final auth = AuthProvider(authService: FakeAuthService());
    await auth.initialize();
    addTearDown(auth.dispose);
    SharedPreferences.resetStatic();
    final storage = IntroStorage('write', seen: true);
    final previous = SharedPreferencesStorePlatform.instance;
    SharedPreferencesStorePlatform.instance = storage;
    addTearDown(() {
      SharedPreferences.resetStatic();
      SharedPreferencesStorePlatform.instance = previous;
    });
    await tester.pumpWidget(
      ChangeNotifierProvider.value(
        value: auth,
        child: MaterialApp(
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: const SplashScreen(),
          routes: {'S05': (_) => const Scaffold(body: Text('login'))},
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.text('login'), findsOneWidget);
    expect(storage.writes, 0);
  });
}
