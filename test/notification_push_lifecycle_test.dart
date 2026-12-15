import 'dart:async';
import 'dart:convert';

// ignore: depend_on_referenced_packages
import 'package:firebase_core_platform_interface/test.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/services/notifications/notification_service.dart';
import 'package:sign_voice/services/notifications/notification_background.dart';
import 'package:sign_voice/services/notifications/push_notice.dart';

import 'auth_fixtures.dart';
import 'notification_delete_test.dart' show DeleteFixture;
import 'user_data_integration_test.dart' show ok;

class _Fixture extends DeleteFixture {
  bool failLoad = false;
  Completer<http.Response>? pending;
  Completer<http.Response>? mutation;
  List<Map<String, dynamic>>? rows;
  int loads = 0;
  final registrations = <String>[];
  @override
  Future<http.Response> handle(http.Request request) async {
    if (request.method != 'GET' &&
        request.url.path.contains('/users/notifications') &&
        mutation != null) {
      return mutation!.future;
    }
    if (request.url.path.endsWith('/notification-devices')) {
      registrations.add(request.body);
      return ok({'registered': true});
    }
    if (request.method == 'GET' &&
        request.url.path.endsWith('/users/notifications')) {
      loads++;
      if (pending != null) return pending!.future;
      if (failLoad) return http.Response('{}', 503);
      if (rows != null) {
        return ok({'items': rows, 'unread': unread, 'total': total});
      }
    }
    return super.handle(request);
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const local = MethodChannel('dexterous.com/flutter/local_notifications');
  const fcm = MethodChannel('plugins.flutter.io/firebase_messaging');
  final messenger =
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
  final calls = <MethodCall>[];
  Map<String, dynamic>? active;
  String? tapPayload;
  String? tapRoute() => tapPayload?.startsWith('{') == true
      ? (jsonDecode(tapPayload!) as Map)['route'] as String?
      : tapPayload;
  Completer<void>? deletingToken;
  bool offline = false;
  var tokenVersion = 0;
  setUp(() {
    setupFirebaseCoreMocks();
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
    AndroidFlutterLocalNotificationsPlugin.registerWith();
    SharedPreferences.setMockInitialValues({
      'notification_owner': testUser().id,
    });
    calls.clear();
    active = null;
    tapPayload = null;
    deletingToken = null;
    offline = false;
    tokenVersion = 0;
    messenger.setMockMethodCallHandler(
      const MethodChannel('flutter_timezone'),
      (_) async => 'Asia/Ho_Chi_Minh',
    );
    messenger.setMockMethodCallHandler(local, (call) async {
      calls.add(call);
      if (call.method == 'show') {
        final args = Map<String, dynamic>.from(call.arguments as Map);
        active = {
          'id': args['id'],
          'tag': args['platformSpecifics']['tag'],
          'channelId': args['platformSpecifics']['channelId'],
          'title': args['title'],
          'body': args['body'],
          'groupKey': null,
          'bigText': null,
        };
        tapPayload = args['payload'] as String?;
      } else if (call.method == 'cancelAll' ||
          (call.method == 'cancel' &&
              call.arguments['tag'] == PushNotice.systemTag)) {
        active = null;
        tapPayload = null;
      }
      return switch (call.method) {
        'getActiveNotifications' => [?active],
        'initialize' || 'areNotificationsEnabled' => true,
        'canScheduleExactNotifications' => false,
        'pendingNotificationRequests' => <Map<String, dynamic>>[],
        _ => null,
      };
    });
    messenger.setMockMethodCallHandler(fcm, (call) async {
      calls.add(call);
      switch (call.method) {
        case 'Messaging#getToken':
          return {'token': 'isolated-device-token-$tokenVersion'};
        case 'Messaging#deleteToken':
          if (offline) throw PlatformException(code: 'offline');
          await deletingToken?.future;
          tokenVersion++;
          return null;
        case 'Messaging#setAutoInitEnabled':
          return {'isAutoInitEnabled': call.arguments['enabled']};
        default:
          return null;
      }
    });
  });
  tearDown(() {
    debugDefaultTargetPlatformOverride = null;
    for (final channel in [
      local,
      fcm,
      const MethodChannel('flutter_timezone'),
    ]) {
      messenger.setMockMethodCallHandler(channel, null);
    }
  });
  Future<void> drain() =>
      Future<void>.delayed(const Duration(milliseconds: 50));
  Future<(NotificationService, AppState, _Fixture)> host({
    void Function(String)? onOpen,
  }) async {
    final fixture = _Fixture();
    final state = AppState(service: fixture.service)
      ..bindAccount(testUser().id, asGuest: false);
    await state.synchronize();
    final service = NotificationService(state, onOpen: onOpen ?? (_) {})
      ..start();
    addTearDown(() {
      service.dispose();
      state.dispose();
      fixture.api.dispose();
    });
    await service.retry(waitForPush: true);
    expect(service.pushReady, true);
    return (service, state, fixture);
  }

  Future<void> native(
    MethodChannel channel,
    String method,
    Map<String, dynamic> arguments,
  ) async {
    final done = Completer<void>();
    // ignore: deprecated_member_use
    messenger.handlePlatformMessage(
      channel.name,
      const StandardMethodCodec().encodeMethodCall(
        MethodCall(method, arguments),
      ),
      (_) => done.complete(),
    );
    await done.future;
    await drain();
  }

  Future<void> push(
    String route, {
    int count = 2,
  }) => native(fcm, 'Messaging#onMessage', {
    'data': {
      'userId': testUser().id,
      'notificationId': 'b' * 24,
      'title': 'New reward',
      'body': 'Keep this content',
      'route': route,
      'unreadCount': '$count',
      'expiresAt':
          '${DateTime.now().add(const Duration(days: 1)).millisecondsSinceEpoch}',
    },
  });
  List<MethodCall> badgeCalls() => calls
      .where(
        (call) =>
            call.method == 'show' ||
            (call.method == 'cancel' &&
                call.arguments['tag'] == PushNotice.systemTag),
      )
      .toList();

  for (final count in [2, 3]) {
    test(
      'foreground push then GET $count retains the push content and tap route',
      () async {
        final opened = <String>[];
        final (service, _, fixture) = await host(onOpen: opened.add);
        fixture.unread = count;
        calls.clear();
        await push('/rewards');
        expect(service.unreadCount, count);
        final shown = badgeCalls().last.arguments as Map;
        expect(
          (jsonDecode(shown['payload'] as String) as Map)['route'],
          '/rewards',
        );
        expect(shown['title'], 'New reward');
        expect(shown['platformSpecifics']['number'], count);
        await native(local, 'didReceiveNotificationResponse', {
          'notificationId': PushNotice.systemId,
          'notificationResponseType': 0,
          'payload': tapPayload,
        });
        expect(opened, ['/rewards']);
        expect(fixture.read, true);
      },
    );
  }

  test(
    'native tap waits for read acknowledgement and rejects a different owner',
    () async {
      final opened = <String>[];
      final (service, _, fixture) = await host(onOpen: opened.add);
      await push('/app/giao-vien');
      final payload = tapPayload;
      fixture.mutation = Completer<http.Response>();
      await native(local, 'didReceiveNotificationResponse', {
        'notificationId': PushNotice.systemId,
        'notificationResponseType': 0,
        'payload': payload,
      });
      expect(opened, isEmpty);
      fixture.mutation!.complete(http.Response('{}', 503));
      await drain();
      expect(opened, ['/notifications']);
      expect(fixture.read, false);
      opened.clear();
      fixture.mutation = null;
      await native(local, 'didReceiveNotificationResponse', {
        'notificationId': PushNotice.systemId,
        'notificationResponseType': 0,
        'payload': jsonEncode({
          ...jsonDecode(payload!) as Map,
          'owner': 'c' * 24,
        }),
      });
      expect(opened, isEmpty);
      expect(fixture.read, false);
      await native(local, 'didReceiveNotificationResponse', {
        'notificationId': PushNotice.systemId,
        'notificationResponseType': 0,
        'payload': payload,
      });
      expect(opened, ['/app/giao-vien']);
      expect(fixture.read, true);
      expect(service.unreadCount, fixture.unread);
    },
  );

  test(
    'failed GET preserves the push count over a cached zero snapshot',
    () async {
      final (service, _, fixture) = await host();
      fixture.unread = 0;
      await service.loadInbox(force: true);
      await drain();
      fixture.failLoad = true;
      calls.clear();
      await push('/learn', count: 1);
      expect(service.inboxError, isNotNull);
      expect(service.unreadCount, 1);
      expect(badgeCalls(), hasLength(1));
      expect(badgeCalls().single.arguments['platformSpecifics']['number'], 1);
      fixture.failLoad = false;
      await service.loadInbox(force: true);
      await drain();
      expect(badgeCalls().last.method, 'cancel');
    },
  );

  test('a GET started before the push cannot overwrite its count', () async {
    final (service, _, fixture) = await host();
    fixture.pending = Completer<http.Response>();
    final loading = service.loadInbox(force: true);
    await drain();
    final loads = fixture.loads;
    await push('/rewards', count: 4);
    expect(service.unreadCount, 4);
    final pending = fixture.pending!;
    fixture.pending = null;
    fixture.failLoad = true;
    pending.complete(ok({'items': [], 'unread': 0}));
    await loading;
    await drain();
    expect(fixture.loads, loads + 1);
    expect(service.unreadCount, 4);
    expect(badgeCalls().last.arguments['platformSpecifics']['number'], 4);
  });

  test(
    'PATCH after a failed GET reduces the effective bell and launcher count',
    () async {
      final (service, _, fixture) = await host();
      fixture.failLoad = true;
      await push('/rewards', count: 2);
      expect(await service.markRead(service.inbox.single), true);
      await drain();
      expect(service.unreadCount, 1);
      expect(badgeCalls().last.arguments['platformSpecifics']['number'], 1);
    },
  );

  test(
    'failed refresh while PATCH is pending still reconciles the push count',
    () async {
      final (service, _, fixture) = await host();
      fixture.failLoad = true;
      await push('/rewards', count: 2);
      fixture.mutation = Completer<http.Response>();
      final reading = service.markRead(service.inbox.single);
      await drain();
      final loads = fixture.loads;
      service.refreshInbox();
      await drain();
      expect(fixture.loads, loads + 1);
      expect(service.inboxLoading, false);
      expect(service.inboxError, isNotNull);
      fixture.mutation!.complete(ok({}));
      expect(await reading, true);
      await drain();
      expect(service.unreadCount, 1);
      expect(badgeCalls().last.arguments['platformSpecifics']['number'], 1);
    },
  );

  for (final getFirst in [false, true]) {
    test(
      'overlapping GET with old rows and new total is discarded (GET first: $getFirst)',
      () async {
        final (service, _, fixture) = await host();
        fixture.rows = [
          {'_id': 'notice', 'read': false},
          {'_id': 'other', 'read': false},
        ];
        fixture.unread = 2;
        await service.loadInbox(force: true);
        await drain();
        calls.clear();
        fixture.pending = Completer<http.Response>();
        if (getFirst) unawaited(service.loadInbox(force: true));
        fixture.mutation = Completer<http.Response>();
        final reading = service.markRead(service.inbox.first);
        await drain();
        if (!getFirst) unawaited(service.loadInbox(force: true));
        await drain();
        final loads = fixture.loads;
        final pending = fixture.pending!;
        fixture.pending = null;
        pending.complete(
          ok({
            'items': [
              {'_id': 'notice', 'read': false},
              {'_id': 'other', 'read': false},
            ],
            'unread': 1,
            'total': 2,
          }),
        );
        await drain();
        expect(service.unreadCount, 1);
        expect(badgeCalls().last.arguments['platformSpecifics']['number'], 1);
        expect(badgeCalls().where((call) => call.method == 'cancel'), isEmpty);
        expect(fixture.loads, loads);
        fixture.rows = [
          {'_id': 'notice', 'read': true, 'title': 'Fresh server row'},
          {'_id': 'other', 'read': false},
        ];
        fixture.unread = 1;
        fixture.mutation!.complete(ok({}));
        expect(await reading, true);
        await drain();
        expect(fixture.loads, loads + 1);
        expect(service.unreadCount, 1);
        expect(badgeCalls().last.arguments['platformSpecifics']['number'], 1);
        expect(service.inbox.first['title'], 'Fresh server row');
        expect(badgeCalls().where((call) => call.method == 'cancel'), isEmpty);
      },
    );
  }

  for (final getFirst in [true, false]) {
    test(
      'a GET outliving PATCH is discarded before the fresh GET applies (GET first: $getFirst)',
      () async {
        final (service, _, fixture) = await host();
        fixture.unread = 2;
        await service.loadInbox(force: true);
        fixture.pending = Completer<http.Response>();
        final loading = getFirst ? service.loadInbox(force: true) : null;
        fixture.mutation = Completer<http.Response>();
        final reading = service.markRead(service.inbox.single);
        await drain();
        final duringPatch = getFirst ? null : service.loadInbox(force: true);
        await drain();
        fixture.mutation!.complete(ok({}));
        expect(await reading, true);
        final loads = fixture.loads;
        final stale = fixture.pending!;
        fixture.pending = Completer<http.Response>();
        stale.complete(ok({'items': [], 'unread': 0, 'total': 0}));
        await loading;
        await duringPatch;
        await drain();
        expect(service.unreadCount, 1);
        expect(fixture.loads, loads + 1);
        final fresh = fixture.pending!;
        fixture.pending = null;
        fresh.complete(
          ok({
            'items': [
              {'_id': 'server', 'read': false},
            ],
            'unread': 3,
            'total': 3,
          }),
        );
        await drain();
        expect(service.unreadCount, 3);
        expect(service.inbox.single['_id'], 'server');
      },
    );
  }

  test(
    'a read pushed off the 50-row page is reconciled by the server',
    () async {
      final (service, _, fixture) = await host();
      fixture.unread = 51;
      fixture.total = 51;
      await service.loadInbox(force: true);
      fixture.mutation = Completer<http.Response>();
      final reading = service.markRead(service.inbox.single);
      fixture.rows = List.generate(50, (i) => {'_id': 'new-$i', 'read': false});
      await service.loadInbox(force: true);
      await drain();
      expect(service.unreadCount, 50);
      expect(service.inbox.single['_id'], 'notice');
      final loads = fixture.loads;
      fixture.unread = 50;
      fixture.mutation!.complete(ok({}));
      expect(await reading, true);
      await drain();
      expect(fixture.loads, loads + 1);
      expect(service.inbox, hasLength(50));
      expect(service.unreadCount, 50);
      expect(badgeCalls().last.arguments['platformSpecifics']['number'], 50);
    },
  );

  test(
    'failed post-mutation GET keeps the optimistic value until a normal load',
    () async {
      final (service, _, fixture) = await host();
      fixture.unread = 2;
      await service.loadInbox(force: true);
      fixture.failLoad = true;
      final loads = fixture.loads;
      expect(await service.markRead(service.inbox.single), true);
      await drain();
      expect(fixture.loads, loads + 1);
      expect(service.inboxError, isNotNull);
      expect(service.unreadCount, 1);
      expect(badgeCalls().last.arguments['platformSpecifics']['number'], 1);
      await drain();
      expect(fixture.loads, loads + 1);
      fixture.failLoad = false;
      fixture.unread = 3;
      await service.loadInbox();
      await drain();
      expect(fixture.loads, loads + 2);
      expect(service.unreadCount, 3);
    },
  );

  test(
    'delete-all overlapping a GET and PATCH refetches after the last mutation',
    () async {
      final (service, _, fixture) = await host();
      fixture.unread = 2;
      await service.loadInbox(force: true);
      fixture.pending = Completer<http.Response>();
      final loading = service.loadInbox(force: true);
      fixture.mutation = Completer<http.Response>();
      final patch = fixture.mutation!;
      final reading = service.markRead(service.inbox.single);
      await drain();
      fixture.mutation = Completer<http.Response>();
      final clearing = service.clearNotifications();
      await drain();
      final stale = fixture.pending!;
      fixture.pending = null;
      stale.complete(
        ok({
          'items': [
            {'_id': 'stale', 'read': false},
          ],
          'unread': 2,
        }),
      );
      await loading;
      final loads = fixture.loads;
      fixture.mutation!.complete(ok({}));
      expect(await clearing, true);
      await drain();
      expect(fixture.loads, loads);
      expect(service.inbox, isEmpty);
      expect(service.unreadCount, 0);
      fixture.deleted = true;
      patch.complete(ok({}));
      expect(await reading, true);
      await drain();
      expect(fixture.loads, loads + 1);
      expect(service.inbox, isEmpty);
      expect(service.unreadCount, 0);
    },
  );

  for (final clear in [false, true]) {
    test(
      '${clear ? 'clear' : 'delete'} with a failed refresh during the request keeps its optimistic count',
      () async {
        final (service, _, fixture) = await host();
        fixture.failLoad = true;
        await push('/rewards', count: 2);
        fixture.mutation = Completer<http.Response>();
        final deleting = clear
            ? service.clearNotifications()
            : service.deleteNotification(service.inbox.single).done;
        service.refreshInbox();
        fixture.mutation!.complete(ok({}));
        expect(await deleting, true);
        await drain();
        expect(service.inboxError, isNotNull);
        expect(service.unreadCount, clear ? 0 : 1);
        if (clear) {
          expect(badgeCalls().last.method, 'cancel');
        } else {
          expect(badgeCalls().last.arguments['platformSpecifics']['number'], 1);
        }
      },
    );
  }

  for (final fails in [false, true]) {
    test(
      'clear after a failed GET ${fails ? 'rolls back' : 'clears'} the effective count',
      () async {
        final (service, _, fixture) = await host();
        fixture.failLoad = true;
        fixture.failDelete = fails;
        await push('/rewards', count: 2);
        expect(await service.clearNotifications(), !fails);
        await drain();
        expect(service.unreadCount, fails ? 2 : 0);
        if (fails) {
          expect(service.inbox, hasLength(1));
          expect(badgeCalls().last.arguments['platformSpecifics']['number'], 2);
        } else {
          expect(badgeCalls().last.method, 'cancel');
        }
      },
    );
  }

  for (final undo in [false, true]) {
    test(
      'delete after failed GET restores effective count on ${undo ? 'undo' : 'failure'}',
      () async {
        final (service, _, fixture) = await host();
        fixture.failLoad = true;
        fixture.failDelete = true;
        await push('/rewards', count: 2);
        final deletion = service.deleteNotification(service.inbox.single);
        expect(service.unreadCount, 1);
        if (undo) deletion.undo();
        expect(await deletion.done, undo);
        await drain();
        expect(service.unreadCount, 2);
        expect(badgeCalls().last.arguments['platformSpecifics']['number'], 2);
      },
    );
  }

  for (final clear in [false, true]) {
    test(
      '${clear ? 'clear failure' : 'delete undo'} preserves a push count below the stale cache',
      () async {
        final (service, _, fixture) = await host();
        fixture.failLoad = true;
        fixture.failDelete = true;
        await push('/rewards', count: 0);
        if (clear) {
          expect(await service.clearNotifications(), false);
        } else {
          final deletion = service.deleteNotification(service.inbox.single);
          deletion.undo();
          await deletion.done;
        }
        await drain();
        expect(service.unreadCount, 0);
        expect(badgeCalls().last.method, 'cancel');
      },
    );
    for (final fails in [false, true]) {
      test(
        'newer push wins over ${clear ? 'clear' : 'PATCH'} ${fails ? 'failure' : 'success'} while GET fails',
        () async {
          final (service, _, fixture) = await host();
          fixture.failLoad = true;
          await push('/rewards', count: 2);
          fixture.mutation = Completer<http.Response>();
          final mutation = clear
              ? service.clearNotifications()
              : service.markRead(service.inbox.single);
          await drain();
          await push('/learn', count: 4);
          final loads = fixture.loads;
          fixture.mutation!.complete(fails ? http.Response('{}', 503) : ok({}));
          expect(await mutation, !fails);
          await drain();
          expect(fixture.loads, loads + 1);
          expect(service.unreadCount, 4);
          expect(badgeCalls().last.arguments['platformSpecifics']['number'], 4);
        },
      );
    }
  }

  test('pre-resume GET zero cannot cancel a newer background push', () async {
    final opened = <String>[];
    final (service, _, fixture) = await host(onOpen: opened.add);
    fixture.unread = 0;
    await service.loadInbox(force: true);
    await drain();
    final oldGet = Completer<http.Response>();
    final freshGet = Completer<http.Response>();
    fixture.pending = oldGet;
    final loading = service.loadInbox(force: true);
    await drain();
    final loads = fixture.loads;
    await showPushNotice(
      FlutterLocalNotificationsPlugin(),
      const PushNotice(
        'background',
        'Learn now',
        'New lesson',
        '/learn',
        unreadCount: 1,
      ),
    );
    calls.clear();
    service.refreshInbox();
    fixture.pending = freshGet;
    oldGet.complete(ok({'items': [], 'unread': 0, 'total': 0}));
    await loading;
    await drain();
    expect(fixture.loads, loads + 1);
    expect(service.inboxLoading, true);
    expect(badgeCalls(), isEmpty);
    expect(active!['title'], 'Learn now');
    expect(active!['body'], 'New lesson');
    expect(tapRoute(), '/learn');
    freshGet.complete(
      ok({
        'items': [
          {'_id': 'background', 'read': false},
        ],
        'unread': 1,
        'total': 1,
      }),
    );
    await drain();
    expect(service.inboxLoading, false);
    expect(service.unreadCount, 1);
    expect(service.inbox.single['_id'], 'background');
    expect(badgeCalls().where((call) => call.method == 'cancel'), isEmpty);
    expect(badgeCalls().last.arguments['platformSpecifics']['number'], 1);
    expect(active!['title'], 'Learn now');
    expect(active!['body'], 'New lesson');
    expect(tapRoute(), '/learn');
    await native(local, 'didReceiveNotificationResponse', {
      'notificationId': PushNotice.systemId,
      'notificationResponseType': 0,
      'payload': tapPayload,
    });
    expect(opened, ['/learn']);
  });

  test('resume preserves the newer background content and tap route', () async {
    final opened = <String>[];
    final (service, _, fixture) = await host(onOpen: opened.add);
    await push('/rewards', count: 1);
    await showPushNotice(
      FlutterLocalNotificationsPlugin(),
      const PushNotice(
        'background',
        'Learn now',
        'New lesson',
        '/learn',
        unreadCount: 2,
      ),
    );
    fixture.unread = 2;
    service.refreshInbox();
    await drain();
    expect(active!['title'], 'Learn now');
    expect(active!['body'], 'New lesson');
    expect(tapRoute(), '/learn');
    await native(local, 'didReceiveNotificationResponse', {
      'notificationId': PushNotice.systemId,
      'notificationResponseType': 0,
      'payload': tapPayload,
    });
    expect(opened, ['/learn']);
  });

  test(
    'resume GET zero cancels background notice despite cached zero',
    () async {
      final (service, _, fixture) = await host();
      fixture.unread = 0;
      await service.loadInbox(force: true);
      await drain();
      await showPushNotice(
        FlutterLocalNotificationsPlugin(),
        const PushNotice(
          'background',
          'Learn now',
          'New lesson',
          '/learn',
          unreadCount: 1,
        ),
      );
      calls.clear();
      service.refreshInbox();
      await drain();
      expect(service.unreadCount, 0);
      expect(active, isNull);
      expect(badgeCalls().last.method, 'cancel');
    },
  );

  test('a cleared notice is not resurrected by a later inbox count', () async {
    final (service, _, fixture) = await host();
    await push('/rewards', count: 1);
    fixture.unread = 0;
    await service.loadInbox(force: true);
    await drain();
    fixture.unread = 1;
    await service.loadInbox(force: true);
    await drain();
    expect(tapRoute(), '/notifications');
    expect(active!['title'], isNot('New reward'));
  });

  test('a consumed notice is replaced by an inbox summary', () async {
    final opened = <String>[];
    final (service, _, fixture) = await host(onOpen: opened.add);
    await push('/rewards', count: 1);
    await native(local, 'didReceiveNotificationResponse', {
      'notificationId': PushNotice.systemId,
      'notificationResponseType': 0,
      'payload': '/rewards',
    });
    fixture.unread = 2;
    await service.loadInbox(force: true);
    await drain();
    expect(opened, ['/rewards']);
    expect(tapRoute(), '/notifications');
    expect(active!['title'], isNot('New reward'));
  });

  test('inbox summary text follows the synchronized unread count', () async {
    final (service, _, fixture) = await host();
    await drain();
    expect(active!['body'], 'Thông báo, 1 chưa đọc');
    fixture.unread = 3;
    await service.loadInbox(force: true);
    await drain();
    expect(active!['body'], 'Thông báo, 3 chưa đọc');
  });

  for (final undo in [true, false]) {
    test(
      'push during delete retains count and reloads after ${undo ? 'undo' : 'commit'}',
      () async {
        final (service, _, fixture) = await host();
        final deletion = service.deleteNotification(service.inbox.single);
        await drain();
        final loads = fixture.loads;
        calls.clear();
        await push('/rewards', count: 2);
        expect(service.unreadCount, 2);
        expect(fixture.loads, loads);
        expect(badgeCalls().last.arguments['platformSpecifics']['number'], 2);
        if (undo) deletion.undo();
        await deletion.done;
        await drain();
        expect(fixture.loads, loads + 1);
        expect(service.unreadCount, undo ? 1 : 0);
      },
    );
  }

  for (final fails in [false, true]) {
    test(
      'logout with ready=false retires the FCM token ${fails ? 'offline and retries' : 'online'}',
      () async {
        final (service, state, _) = await host();
        offline = fails;
        calls.clear();
        state.unbindAccount();
        expect(state.ready, false);
        await service.retry(waitForPush: true);
        expect(
          calls.where((call) => call.method == 'Messaging#deleteToken'),
          isNotEmpty,
        );
        final prefs = await SharedPreferences.getInstance();
        expect(prefs.getString('notification_owner'), isNull);
        expect(prefs.getBool('notification_token_retired') == true, fails);
        if (fails) {
          offline = false;
          await service.retry(waitForPush: true);
          expect(prefs.getBool('notification_token_retired'), isNull);
        }
      },
    );
  }

  test('late A token deletion completes before B can register a new token', () async {
    final (service, state, fixture) = await host();
    fixture.registrations.clear();
    deletingToken = Completer<void>();
    state.unbindAccount();
    await drain();
    expect(
      calls.where((call) => call.method == 'Messaging#deleteToken'),
      isNotEmpty,
    );
    state.bindAccount('c' * 24, asGuest: false);
    await state.synchronize();
    // Exceed the old deletion timeout: timing out does not cancel native work.
    await Future<void>.delayed(const Duration(seconds: 11));
    expect(fixture.registrations, isEmpty);
    deletingToken!.complete();
    await service.retry(waitForPush: true);
    expect(fixture.registrations, isNotEmpty);
    expect(
      fixture.registrations.every(
        (body) => body.contains('isolated-device-token-1'),
      ),
      true,
    );
    final registration = calls.lastIndexWhere(
      (call) => call.method == 'Messaging#getToken',
    );
    expect(
      calls
          .skip(registration + 1)
          .where((call) => call.method == 'Messaging#deleteToken'),
      isEmpty,
    );
  });
}
