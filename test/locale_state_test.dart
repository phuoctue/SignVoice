import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/services/user/guest_preferences.dart';
import 'package:http/http.dart' as http;

import 'user_data_integration_test.dart' show UserDataFixture;

class LocaleFixture extends UserDataFixture {
  bool offline = false;
  bool failAfterFirst = false;
  Completer<void>? hold;
  final writes = <String>[];

  @override
  Future<http.Response> handle(http.Request request) async {
    if (request.method == 'PATCH' &&
        request.url.path.endsWith('/users/settings')) {
      writes.add(request.body);
      await hold?.future;
      if (offline || (failAfterFirst && writes.length > 1)) {
        return http.Response('{}', 503);
      }
    }
    return super.handle(request);
  }
}

void main() {
  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    await GuestPreferences.restore();
  });

  test('device language restores before first frame and rejects unsupported values', () async {
    SharedPreferences.setMockInitialValues({'signvoice-locale': 'en'});
    final state = AppState();
    await state.restoreLocale();
    expect(state.locale, const Locale('en'));
    await state.setLocale(const Locale('fr'));
    expect(state.locale, const Locale('en'));
    state.unbindAccount();
    expect(state.locale, const Locale('en'));
    state.dispose();
  });

  test(
    'account language wins on login, offline choice retries only for its owner',
    () async {
      final fixture = LocaleFixture()..settings = {'language': 'en'};
      final state = AppState(service: fixture.service);
      state.bindAccount('owner', asGuest: false);
      await state.synchronize();
      expect(state.locale, const Locale('en'));
      fixture.offline = true;
      await state.setLocale(const Locale('vi'));
      expect(state.locale, const Locale('vi'));
      expect(
        (await SharedPreferences.getInstance()).getString('signvoice-locale'),
        'vi',
      );
      fixture.offline = false;
      await state.synchronize();
      expect(fixture.settings['language'], 'vi');
      fixture.offline = true;
      await state.setLocale(const Locale('en'));
      state.unbindAccount();
      fixture.settings = {'language': 'vi'};
      fixture.offline = false;
      state.bindAccount('other', asGuest: false);
      await state.synchronize();
      expect(state.locale, const Locale('vi'));
      expect(fixture.settings['language'], 'vi');
      state.dispose();
      fixture.api.dispose();
    },
  );

  test(
    'delayed language save cannot change next account or device locale',
    () async {
      final fixture = LocaleFixture()..settings = {'language': 'vi'};
      final state = AppState(service: fixture.service);
      state.bindAccount('owner', asGuest: false);
      await state.synchronize();
      fixture.hold = Completer<void>();
      final Future<bool> saving = state.setLocale(const Locale('en'));
      await Future<void>.delayed(Duration.zero);
      state.unbindAccount();
      state.bindAccount('other', asGuest: false);
      await state.synchronize();
      fixture.hold!.complete();
      await saving;
      expect(state.locale, const Locale('vi'));
      expect(
        (await SharedPreferences.getInstance()).getString('signvoice-locale'),
        'vi',
      );
      state.dispose();
      fixture.api.dispose();
    },
  );

  test('guest language transfers once with guest preferences', () async {
    final guest = AppState()..guest = true;
    await guest.setLocale(const Locale('en'));
    expect((await GuestPreferences.read())['language'], 'en');
    guest.dispose();
    final fixture = LocaleFixture()..settings = {'language': 'vi'};
    final account = AppState(service: fixture.service);
    account.bindAccount('owner', asGuest: false);
    await account.synchronize();
    expect(account.locale, const Locale('en'));
    expect(fixture.settings['language'], 'en');
    expect(await GuestPreferences.read(), isEmpty);
    account.dispose();
    fixture.api.dispose();
  });

  test(
    'older save of the same language cannot clear a newer offline choice',
    () async {
      final fixture = LocaleFixture()..settings = {'language': 'vi'};
      final state = AppState(service: fixture.service);
      state.bindAccount('owner', asGuest: false);
      await state.synchronize();
      fixture.hold = Completer<void>();
      final first = state.setLocale(const Locale('en'));
      await Future<void>.delayed(Duration.zero);
      final second = state.setLocale(const Locale('vi'));
      final third = state.setLocale(const Locale('en'));
      fixture.failAfterFirst = true;
      fixture.hold!.complete();
      await Future.wait([first, second, third]);
      expect(state.locale, const Locale('en'));
      expect(
        (await SharedPreferences.getInstance()).getString(
          'signvoice-pending-locale',
        ),
        '{"owner":"owner","language":"en"}',
      );
      fixture.failAfterFirst = false;
      expect(await state.retryLocale(), isTrue);
      expect(
        (await SharedPreferences.getInstance()).getString(
          'signvoice-pending-locale',
        ),
        isNull,
      );
      state.dispose();
      fixture.api.dispose();
    },
  );

  test(
    'offline choice survives process recreation for the same account',
    () async {
      final fixture = LocaleFixture()..settings = {'language': 'vi'};
      final state = AppState(service: fixture.service);
      state.bindAccount('owner', asGuest: false);
      await state.synchronize();
      fixture.offline = true;
      await state.setLocale(const Locale('en'));
      state.dispose();
      final restored = AppState(service: fixture.service);
      await restored.restoreLocale();
      expect(restored.locale, const Locale('en'));
      fixture.offline = false;
      restored.bindAccount('owner', asGuest: false);
      await restored.synchronize();
      expect(fixture.settings['language'], 'en');
      expect(
        (await SharedPreferences.getInstance()).getString(
          'signvoice-pending-locale',
        ),
        isNull,
      );
      restored.dispose();
      fixture.api.dispose();
    },
  );
  test(
    'failed guest language transfer belongs to the first signed-in account',
    () async {
      await GuestPreferences.save({'language': 'en'});
      final fixture = LocaleFixture()
        ..settings = {'language': 'vi'}
        ..offline = true;
      final state = AppState(service: fixture.service);
      state.bindAccount('first', asGuest: false);
      await state.synchronize();
      expect(state.locale, const Locale('en'));
      state.unbindAccount();
      fixture.offline = false;
      fixture.settings = {'language': 'vi'};
      state.bindAccount('second', asGuest: false);
      await state.synchronize();
      expect(state.locale, const Locale('vi'));
      expect(fixture.settings['language'], 'vi');
      state.dispose();
      fixture.api.dispose();
    },
  );
}
