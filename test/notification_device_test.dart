import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:http/http.dart' as http;
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/services/notifications/notification_service.dart';
import 'package:sign_voice/services/user/user_data_service.dart';

import 'auth_fixtures.dart';
import 'user_data_integration_test.dart' show UserDataFixture, ok;

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  final messenger =
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
  const channel = MethodChannel('dexterous.com/flutter/local_notifications');
  const timezone = MethodChannel('flutter_timezone');
  final calls = <MethodCall>[];
  var allowed = true;
  var exact = true;
  final installed = <int, Map<String, dynamic>>{};
  setUp(() {
    AndroidFlutterLocalNotificationsPlugin.registerWith();
    calls.clear();
    allowed = true;
    exact = true;
    installed.clear();
    SharedPreferences.setMockInitialValues({
      'notification_owner': testUser().id,
    });
    messenger.setMockMethodCallHandler(
      timezone,
      (_) async => 'Asia/Ho_Chi_Minh',
    );
    messenger.setMockMethodCallHandler(channel, (call) async {
      calls.add(call);
      if (call.method == 'zonedSchedule') {
        installed[call.arguments['id'] as int] = Map<String, dynamic>.from(
          call.arguments as Map,
        );
      }
      if (call.method == 'cancel') installed.remove(call.arguments['id']);
      if (call.method == 'cancelAll' ||
          call.method == 'cancelAllPendingNotifications') {
        installed.clear();
      }
      if (call.method == 'pendingNotificationRequests') {
        return installed.entries
            .map(
              (entry) => {
                'id': entry.key,
                'title': entry.value['title'],
                'body': entry.value['body'],
                'payload': entry.value['payload'],
              },
            )
            .toList();
      }
      return switch (call.method) {
        'initialize' => true,
        'canScheduleExactNotifications' => exact,
        'areNotificationsEnabled' ||
        'requestNotificationsPermission' => allowed,
        _ => null,
      };
    });
  });
  tearDown(() {
    messenger.setMockMethodCallHandler(channel, null);
    messenger.setMockMethodCallHandler(timezone, null);
  });
  test('locale changes replace reminder copy while retaining ids, time and timezone', () async {
    final fixture = UserDataFixture();
    fixture.settings['studyReminder'] = {
      'enabled': true,
      'hour': 19,
      'minute': 30,
      'weekdays': [1, 5],
      'timezone': 'Asia/Ho_Chi_Minh',
    };
    final state = AppState(service: fixture.service)
      ..bindAccount(testUser().id, asGuest: false);
    final service = NotificationService(state, onOpen: (_) {});
    addTearDown(() {
      service.dispose();
      state.dispose();
    });
    await state.synchronize();
    service.start();
    await service.retry();
    expect(installed[7101]?['title'], 'Đến giờ học ký hiệu');
    expect(installed[7101]?['platformSpecifics']['channelShowBadge'], false);
    final before = Map<String, dynamic>.from(installed[7101]!);
    calls.clear();
    await state.setLocale(const Locale('en'));
    for (
      var i = 0;
      i < 100 && installed[7101]?['title'] != 'Time to learn signs';
      i++
    ) {
      await Future<void>.delayed(const Duration(milliseconds: 10));
    }
    expect(installed.keys.toSet(), {7101, 7105});
    expect(installed[7101]?['title'], 'Time to learn signs');
    expect(
      installed[7101]?['body'],
      'Take a few minutes to learn and review signs with SignVoice.',
    );
    expect(installed[7101]?['timeZoneName'], before['timeZoneName']);
    expect(installed[7101]?['scheduledDateTime'], before['scheduledDateTime']);
    expect(
      calls.where(
        (call) => call.method == 'cancel' && call.arguments['id'] == 7101,
      ),
      isNotEmpty,
    );
    await service.testReminder();
    expect(
      calls.lastWhere((call) => call.method == 'show').arguments['title'],
      'SignVoice study reminder',
    );
    await service.testScheduledReminder();
    expect(installed[7098]?['title'], 'SignVoice study schedule test');
    expect(
      installed[7098]?['body'],
      "Your phone's reminder schedule is working.",
    );
    await state.setLocale(const Locale('vi'));
    for (
      var i = 0;
      i < 100 && installed[7101]?['title'] != 'Đến giờ học ký hiệu';
      i++
    ) {
      await Future<void>.delayed(const Duration(milliseconds: 10));
    }
    expect(installed[7101]?['title'], 'Đến giờ học ký hiệu');
  });
  test(
    'installs only selected weekdays and cancels alarms at logout',
    () async {
      final fixture = UserDataFixture();
      fixture.settings['studyReminder'] = {
        'enabled': true,
        'hour': 19,
        'minute': 30,
        'weekdays': [1, 5],
        'timezone': 'Asia/Ho_Chi_Minh',
      };
      final state = AppState(service: fixture.service)
        ..bindAccount(testUser().id, asGuest: false);
      final service = NotificationService(state, onOpen: (_) {});
      addTearDown(() {
        service.dispose();
        state.dispose();
      });
      await state.synchronize();
      await service.retry();
      final scheduled = calls
          .where((call) => call.method == 'zonedSchedule')
          .toList();
      expect(scheduled.map((call) => call.arguments['id']), [7101, 7105]);
      expect(
        scheduled.every(
          (call) =>
              call.arguments['scheduledDateTime'].toString().contains('19:30'),
        ),
        true,
      );
      calls.clear();
      state.unbindAccount();
      await service.retry();
      expect(calls.where((call) => call.method == 'cancelAll'), isNotEmpty);
      expect(calls.where((call) => call.method == 'zonedSchedule'), isEmpty);
    },
  );
  test('keeps existing alarms while the same account is not ready offline', () async {
    // The already stored OS alarms must survive startup until settings arrive.
    // Holding synchronize lets this exercise the exact not-ready state.
    final held = AppState(service: _UnavailableUserData())
      ..bindAccount(testUser().id, asGuest: false);
    final offline = NotificationService(held, onOpen: (_) {});
    addTearDown(() {
      offline.dispose();
      held.dispose();
    });
    await offline.retry();
    expect(
      calls.where(
        (call) =>
            call.method == 'cancelAll' ||
            call.method == 'cancelAllPendingNotifications',
      ),
      isEmpty,
    );
  });
  test('denied permission does not install any reminders', () async {
    allowed = false;
    final fixture = UserDataFixture();
    fixture.settings['studyReminder'] = {
      'enabled': true,
      'hour': 19,
      'minute': 30,
      'weekdays': [1],
      'timezone': 'Asia/Ho_Chi_Minh',
    };
    final state = AppState(service: fixture.service)
      ..bindAccount(testUser().id, asGuest: false);
    final service = NotificationService(state, onOpen: (_) {});
    addTearDown(() {
      service.dispose();
      state.dispose();
    });
    await state.synchronize();
    expect(await service.requestPermission(), false);
    await service.retry();
    expect(calls.where((call) => call.method == 'zonedSchedule'), isEmpty);
  });
  test('V68B acknowledged daily goal replaces the recurring plan, quiet hours install nothing', () async {
    final fixture = _RetentionFixture();
    fixture.settings['language'] = 'en';
    final now = DateTime.now().toUtc().add(const Duration(hours: 7));
    fixture.settings['studyReminder'] = {
      'enabled': true,
      'hour': 19,
      'minute': 0,
      'weekdays': [now.weekday],
      'timezone': 'Asia/Ho_Chi_Minh',
    };
    final state = AppState(service: fixture.service)
      ..bindAccount(testUser().id, asGuest: false);
    final service = NotificationService(state, onOpen: (_) {});
    addTearDown(() {
      service.dispose();
      state.dispose();
    });
    await state.synchronize();
    await service.retry();
    calls.clear();
    fixture.completed = true;
    await service.retry();
    expect(calls.where((call) => call.method == 'zonedSchedule'), hasLength(1));
    final replacement =
        calls.singleWhere((call) => call.method == 'zonedSchedule').arguments
            as Map;
    expect(replacement['matchDateTimeComponents'], isNull);
    expect(replacement['scheduledNotificationRepeatFrequency'], 1);
    expect(replacement['title'], 'Time to learn signs');
    expect(
      replacement['body'],
      'Take a few minutes to learn and review signs with SignVoice.',
    );
    expect(
      calls.where(
        (call) =>
            call.method == 'cancel' &&
            call.arguments['id'] == 7100 + now.weekday,
      ),
      hasLength(1),
    );
    final preferences = await SharedPreferences.getInstance();
    expect(
      preferences.getString('signvoice_goal_completed:${testUser().id}'),
      fixture.date,
    );
    fixture.settings['studyReminder'] = {
      ...fixture.settings['studyReminder'] as Map,
      'hour': 23,
    };
    await state.synchronize();
    await service.retry();
    expect(installed, isEmpty);
  });
  test('resuming preserves a pending inexact alarm instead of pushing it to next week', () async {
    exact = false;
    final fixture = UserDataFixture();
    fixture.settings['studyReminder'] = {
      'enabled': true,
      'hour': 13,
      'minute': 58,
      'weekdays': [1],
      'timezone': 'Asia/Ho_Chi_Minh',
    };
    final state = AppState(service: fixture.service)
      ..bindAccount(testUser().id, asGuest: false);
    final service = NotificationService(state, onOpen: (_) {});
    addTearDown(() {
      service.dispose();
      state.dispose();
    });
    await state.synchronize();
    await service.retry();
    expect(installed.keys, [7101]);
    expect(service.scheduledReminderCount, 1);
    calls.clear();
    await service.retry();
    expect(
      calls.where(
        (call) => [
          'zonedSchedule',
          'cancel',
          'cancelAllPendingNotifications',
        ].contains(call.method),
      ),
      isEmpty,
    );
    expect(installed.keys, [7101]);
    // Recreating the service (app restart) must retain the OS plan too.
    final reopened = NotificationService(state, onOpen: (_) {});
    addTearDown(reopened.dispose);
    await reopened.retry();
    expect(calls.where((call) => call.method == 'zonedSchedule'), isEmpty);
  });
  test(
    'one-minute check uses Android scheduling and survives routine resync',
    () async {
      final fixture = UserDataFixture();
      final state = AppState(service: fixture.service)
        ..bindAccount(testUser().id, asGuest: false);
      final service = NotificationService(state, onOpen: (_) {});
      addTearDown(() {
        service.dispose();
        state.dispose();
      });
      await state.synchronize();
      await service.testScheduledReminder();
      expect(installed.containsKey(7098), isTrue);
      await service.retry();
      expect(installed.containsKey(7098), isTrue);
    },
  );
}

class _RetentionFixture extends UserDataFixture {
  bool completed = false;
  String get date => DateTime.now()
      .toUtc()
      .add(const Duration(hours: 7))
      .toIso8601String()
      .substring(0, 10);
  @override
  Future<http.Response> handle(http.Request request) async {
    if (request.url.path.endsWith('/learning/retention')) {
      return ok({'date': date, 'dailyGoalCompleted': completed});
    }
    return super.handle(request);
  }
}

class _UnavailableUserData extends UserDataService {
  @override
  Future<UserRecord> profile() async => throw StateError('Offline');
  @override
  Future<UserRecord> settings() async => {};
  @override
  Future<UserRecord> conversations({
    int page = 1,
    int limit = 20,
    String search = '',
    String? direction,
    bool? favorite,
  }) async => {'items': [], 'pages': 1};
  @override
  Future<List<UserRecord>> favorites() async => [];
}
