import 'dart:async';
import 'dart:convert';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart'
    show WidgetsBinding, WidgetsBindingObserver, AppLifecycleState;
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_timezone/flutter_timezone.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:timezone/data/latest.dart' as tzdata;
import 'package:timezone/timezone.dart' as tz;

import '../../core/app_state.dart';
import '../../l10n/app_localizations.dart';
import 'notification_background.dart';
import 'push_notice.dart';
import 'deferred_study_reminder.dart';
import 'notification_destination.dart';

/// Coordinates one device with the current account. Operations are serialized so
/// a late save or login cannot leave the previous account's alarms installed.
class NotificationService extends ChangeNotifier with WidgetsBindingObserver {
  NotificationService(this.state, {required this.onOpen});
  List<Map<String, dynamic>> inbox = [];
  bool inboxLoading = false;
  bool deleting = false;
  int? inboxTotal;
  int? _unread;
  int? _pushUnread;
  VoidCallback? _undoDelete;
  int? _inboxEpoch;
  String? inboxError;
  int get unreadCount =>
      _pushUnread ??
      _unread ??
      inbox.where((item) => item['read'] != true).length;
  DateTime? _inboxLoadedAt;
  int _inboxGeneration = 0;
  final AppState state;
  AppLocalizations get _copy => lookupAppLocalizations(state.locale);
  final void Function(String route) onOpen;
  final _local = FlutterLocalNotificationsPlugin();
  bool get supported => defaultTargetPlatform == TargetPlatform.android;
  bool permissionGranted = false, exact = false, pushReady = false;
  int scheduledReminderCount = 0;
  DateTime? nextReminder;
  bool reminderChannelBlocked = false;
  String? pushError;
  static const _settings = MethodChannel('signvoice/notifications');
  int inboxRevision = 0;
  int _pushRevision = 0;
  int _mutationRevision = 0;
  int _mutationsInFlight = 0;
  void refreshInbox() {
    inboxRevision++;
    unawaited(loadInbox(force: true));
    _notify();
  }

  String? error;
  String timezone = 'Asia/Ho_Chi_Minh';
  Future<void>? _initializing;
  Future<void> _queue = Future.value();
  Future<void> _pushQueue = Future.value();
  Future<void>? _pushInitializing;
  Future<void> _ownerWrites = Future.value();
  Future<void> _badgeQueue = Future.value();
  int? _badgeCount;
  bool _reloadInbox = false;
  StreamSubscription<String>? _tokens;
  StreamSubscription<RemoteMessage>? _messages, _opened;
  String? _signature, _owner;
  int _generation = 0;
  bool _disposed = false;
  Timer? _reminderTimer;
  bool _foreground = true;
  ValueNotifier<int>? _learningChanges;
  void _refreshLearning() {
    if (state.studyReminder.enabled) {
      _signature = null;
      refresh();
    }
  }

  void start() {
    WidgetsBinding.instance.addObserver(this);
    _foreground =
        WidgetsBinding.instance.lifecycleState == null ||
        WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed;
    state.addListener(refresh);
    _learningChanges = state.service?.api.learningChanged;
    _learningChanges?.addListener(_refreshLearning);
    _reminderTimer = Timer.periodic(const Duration(minutes: 1), (_) {
      if (_foreground) unawaited(loadInbox(force: true));
      _refreshLearning();
    });
    refresh();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _foreground = state == AppLifecycleState.resumed;
  }

  Future<void> loadInbox({bool force = false}) async {
    if (_disposed ||
        !state.persisted ||
        !state.ready ||
        state.guest ||
        state.accountId == null) {
      return;
    }
    if (deleting) {
      if (force) _reloadInbox = true;
      return;
    }
    if (inboxLoading) {
      if (force) _reloadInbox = true;
      return;
    }
    if (!force &&
        inboxError == null &&
        _inboxLoadedAt != null &&
        DateTime.now().difference(_inboxLoadedAt!) <
            const Duration(seconds: 25)) {
      return;
    }
    final epoch = state.accountEpoch,
        generation = ++_inboxGeneration,
        revision = inboxRevision,
        pushRevision = _pushRevision,
        mutationRevision = _mutationRevision,
        mutationPending = _mutationsInFlight > 0;
    _reloadInbox = false;
    inboxLoading = true;
    inboxError = null;
    _notify();
    try {
      final result = await state.service!.notifications();
      if (_disposed ||
          generation != _inboxGeneration ||
          !state.isCurrent(epoch)) {
        return;
      }
      // Rows and totals can straddle a mutation on the server.
      if (mutationPending ||
          mutationRevision != _mutationRevision ||
          _mutationsInFlight > 0) {
        _reloadInbox = true;
        return;
      }
      if (revision != inboxRevision || pushRevision != _pushRevision) return;
      inboxTotal = (result['total'] as num?)?.toInt();
      _unread = (result['unread'] as num?)?.toInt();
      inbox = (result['items'] as List? ?? [])
          .map((item) => Map<String, dynamic>.from(item as Map))
          .toList();
      _inboxLoadedAt = DateTime.now();
      _pushUnread = null;
      // A background isolate may have changed the system notice, even at count zero.
      _badgeCount = null;
    } catch (_) {
      if (!_disposed &&
          generation == _inboxGeneration &&
          state.isCurrent(epoch)) {
        inboxError = _copy.noticeInboxError;
      }
    } finally {
      if (!_disposed && generation == _inboxGeneration) {
        inboxLoading = false;
        _notify();
        if (_reloadInbox && _mutationsInFlight == 0 && !deleting) {
          unawaited(loadInbox(force: true));
        }
      }
    }
  }

  void _beginMutation() {
    _mutationRevision++;
    _mutationsInFlight++;
  }

  void _finishMutation(int epoch) {
    if (_disposed || !state.isCurrent(epoch)) return;
    _mutationsInFlight--;
    _notify();
    if (_mutationsInFlight == 0) {
      unawaited(loadInbox(force: true));
    }
  }

  void _finishDelete(int epoch) {
    deleting = false;
    _finishMutation(epoch);
  }

  ({VoidCallback undo, Future<bool> done}) deleteNotification(
    Map<String, dynamic> item,
  ) {
    final done = Completer<bool>();
    if (deleting || state.service == null) {
      return (undo: () {}, done: Future.value(true));
    }
    final epoch = state.accountEpoch,
        previous = [...inbox],
        total = inboxTotal,
        unreadBefore = unreadCount,
        overflowUnread =
            (unreadCount - inbox.where((row) => row['read'] != true).length)
                .clamp(0, unreadCount);
    final service = state.service!;
    var waiting = true;
    Timer? timer;
    late VoidCallback onAccountChange;
    void restore() {
      if (!_disposed && state.isCurrent(epoch)) {
        inbox = previous;
        inboxTotal = total;
        _unread =
            (overflowUnread +
                    previous.where((row) => row['read'] != true).length)
                .clamp(0, unreadBefore);
      }
    }

    void undo() {
      if (!waiting) return;
      waiting = false;
      timer?.cancel();
      state.removeListener(onAccountChange);
      _undoDelete = null;
      restore();
      _finishDelete(epoch);
      done.complete(true);
    }

    onAccountChange = () {
      if (!state.isCurrent(epoch)) undo();
    };
    state.addListener(onAccountChange);
    _undoDelete = undo;
    _beginMutation();
    deleting = true;
    _unread = (unreadCount - (item['read'] == true ? 0 : 1)).clamp(
      0,
      unreadCount,
    );
    _pushUnread = null;
    inbox = inbox.where((row) => row['_id'] != item['_id']).toList();
    if (inboxTotal != null) {
      inboxTotal = (inboxTotal! - 1).clamp(0, inboxTotal!);
    }
    _notify();
    timer = Timer(const Duration(seconds: 5), () async {
      waiting = false;
      _undoDelete = null;
      state.removeListener(onAccountChange);
      var success = true;
      try {
        await service.deleteNotification('${item['_id']}');
      } catch (_) {
        success = false;
        restore();
      }
      if (!_disposed && state.isCurrent(epoch)) {
        _finishDelete(epoch);
      }
      done.complete(success);
    });
    return (undo: undo, done: done.future);
  }

  Future<bool> clearNotifications() async {
    if (deleting || state.service == null) return false;
    final epoch = state.accountEpoch,
        previous = [...inbox],
        total = inboxTotal,
        unreadBefore = unreadCount,
        overflowUnread =
            (unreadCount - inbox.where((row) => row['read'] != true).length)
                .clamp(0, unreadCount);
    _beginMutation();
    deleting = true;
    inbox = [];
    inboxTotal = 0;
    _unread = 0;
    _pushUnread = null;
    _notify();
    try {
      await state.service!.clearNotifications();
      return true;
    } catch (_) {
      if (!_disposed && state.isCurrent(epoch)) {
        inbox = previous;
        inboxTotal = total;
        _unread =
            (overflowUnread +
                    previous.where((row) => row['read'] != true).length)
                .clamp(0, unreadBefore);
      }
      return false;
    } finally {
      if (!_disposed && state.isCurrent(epoch)) {
        _finishDelete(epoch);
      }
    }
  }

  Future<bool> markRead(Map<String, dynamic> item) async {
    if (_disposed || state.service == null) return false;
    final epoch = state.accountEpoch,
        wasRead = item['read'],
        current = inbox.where((row) => row['_id'] == item['_id']).firstOrNull,
        decrement = item['read'] != true && current?['read'] != true
            ? unreadCount.clamp(0, 1)
            : 0;
    _beginMutation();
    if (item['read'] != true) {
      _unread = unreadCount - decrement;
      _pushUnread = null;
      item['read'] = true;
      if (current != null) current['read'] = true;
    }
    _notify();
    try {
      await state.service!.readNotification('${item['_id']}');
      if (_disposed || !state.isCurrent(epoch)) return false;
      inboxRevision++;
      return true;
    } catch (_) {
      if (!_disposed && state.isCurrent(epoch) && wasRead != true) {
        item['read'] = wasRead;
        if (current != null) current['read'] = wasRead;
        _unread = (_unread ?? 0) + decrement;
      }
      return false;
    } finally {
      _finishMutation(epoch);
    }
  }

  void _notify() {
    if (_disposed) return;
    notifyListeners();
    if (!supported ||
        !permissionGranted ||
        !state.ready ||
        state.guest ||
        !state.notificationsEnabled ||
        inboxLoading ||
        _inboxLoadedAt == null ||
        _badgeCount == unreadCount) {
      return;
    }
    final count = unreadCount, epoch = state.accountEpoch;
    _badgeCount = count;
    _badgeQueue = _badgeQueue
        .then((_) async {
          await _ownerWrites;
          if (_disposed ||
              !state.isCurrent(epoch) ||
              !state.ready ||
              state.guest ||
              !state.notificationsEnabled ||
              !permissionGranted) {
            return;
          }
          // Android is authoritative: a background push can replace this notice.
          final notice = (await _local.getActiveNotifications())
              .where(
                (item) =>
                    item.id == PushNotice.systemId &&
                    item.tag == PushNotice.systemTag,
              )
              .firstOrNull;
          final preferences = await SharedPreferences.getInstance();
          await preferences.reload();
          final stored = preferences.getString('notification_inbox_notice');
          final tap = stored == null ? null : jsonDecode(stored) as Map;
          if (_disposed ||
              !state.isCurrent(epoch) ||
              !state.ready ||
              state.guest ||
              !state.notificationsEnabled ||
              !permissionGranted ||
              count != unreadCount) {
            return;
          }
          final summary = notice == null || tap?['summary'] == true;
          await showPushNotice(
            _local,
            PushNotice(
              tap?['notificationId'] as String? ?? '000000000000000000000000',
              notice?.title ?? _copy.notifications,
              summary
                  ? _copy.unreadNotifications(count)
                  : notice.body ?? _copy.unreadNotifications(count),
              notice == null
                  ? '/notifications'
                  : tap?['route'] ?? '/notifications',
              unreadCount: count,
              silent: summary,
            ),
            locale: state.locale,
            silent: true,
            owner: state.accountId,
          );
        })
        .catchError((Object _) {
          _badgeCount = null;
        });
  }

  void _openLocalPayload(String? payload, {bool consumeInbox = false}) {
    if (payload?.startsWith('{') != true) {
      unawaited(_open(payload, consumeInbox: consumeInbox));
      return;
    }
    try {
      final data = jsonDecode(payload!) as Map;
      final id = data['notificationId'];
      if (data['owner'] is! String ||
          data['owner'] != state.accountId ||
          state.guest ||
          !state.ready ||
          id is! String ||
          !RegExp(r'^[a-f0-9]{24}$').hasMatch(id)) {
        return;
      }
      unawaited(
        _open(
          data['route'] as String?,
          consumeInbox: consumeInbox,
          notificationId: id,
        ),
      );
    } catch (_) {
      // Malformed or stale native tap payloads cannot navigate or mark a notice.
    }
  }

  Future<void> _open(
    String? route, {
    bool consumeInbox = false,
    String? notificationId,
  }) async {
    if (route != null && isNotificationDestination(route)) {
      final epoch = state.accountEpoch;
      if (notificationId != null) {
        final item =
            inbox.where((row) => row['_id'] == notificationId).firstOrNull ??
            {'_id': notificationId};
        if (!await markRead(item)) {
          if (!_disposed && state.isCurrent(epoch)) onOpen('/notifications');
          return;
        }
        if (_disposed || !state.isCurrent(epoch)) return;
      }
      if (consumeInbox) {
        _badgeCount = null;
        _badgeQueue = _badgeQueue
            .then((_) async {
              await _ownerWrites;
              if (_disposed || !state.isCurrent(epoch)) return;
              await _local.cancel(
                id: PushNotice.systemId,
                tag: PushNotice.systemTag,
              );
            })
            .catchError((Object _) {
              _badgeCount = null;
            });
        _notify();
      }
      onOpen(route);
    }
  }

  Future<void> initialize() =>
      _initializing ??= _initialize().catchError((Object e) {
        _initializing = null;
        throw e;
      });
  Future<void> _initialize() async {
    if (!supported) return;
    tzdata.initializeTimeZones();
    timezone = (await FlutterTimezone.getLocalTimezone()).identifier;
    tz.setLocalLocation(tz.getLocation(timezone));
    _owner = (await SharedPreferences.getInstance()).getString(
      'notification_owner',
    );
    await _local.initialize(
      settings: const InitializationSettings(
        android: AndroidInitializationSettings('ic_stat_study'),
      ),
      onDidReceiveNotificationResponse: (response) => _openLocalPayload(
        response.payload,
        consumeInbox: response.id == PushNotice.systemId,
      ),
    );
    final android = _local
        .resolvePlatformSpecificImplementation<
          AndroidFlutterLocalNotificationsPlugin
        >()!;
    await android.createNotificationChannel(
      AndroidNotificationChannel(
        PushNotice.channelId,
        _copy.noticeUpdatesChannel,
        description: _copy.noticeUpdatesDescription,
        importance: Importance.high,
        showBadge: true,
      ),
    );
    // Channel importance is immutable; retire the previous default-importance channel.
    await android.deleteNotificationChannel(channelId: 'signvoice_updates');
    permissionGranted = await android.areNotificationsEnabled() ?? false;
    exact = await android.canScheduleExactNotifications() ?? false;
    final launch = await _local.getNotificationAppLaunchDetails();
    if (launch?.didNotificationLaunchApp == true) {
      _openLocalPayload(
        launch?.notificationResponse?.payload,
        consumeInbox: launch?.notificationResponse?.id == PushNotice.systemId,
      );
    }
    _notify();
  }

  Future<void> openDeviceSettings({bool battery = false}) async {
    if (supported) {
      await _settings.invokeMethod<void>(
        battery ? 'openBatterySettings' : 'openNotificationSettings',
      );
    }
  }

  void _enqueuePush(int generation) {
    _pushQueue = _pushQueue
        .then((_) async {
          if (_disposed || generation != _generation) return;
          await _ownerWrites;
          if (!pushReady) {
            final initializing = _pushInitializing ??= _initializePush();
            try {
              await initializing;
            } finally {
              _pushInitializing = null;
            }
          }
          if (_disposed || generation != _generation || !pushReady) return;
          final preferences = await SharedPreferences.getInstance();
          final inactive =
              state.guest ||
              state.accountId == null ||
              !state.notificationsEnabled ||
              !permissionGranted;
          if (inactive ||
              preferences.getBool('notification_token_retired') == true) {
            await FirebaseMessaging.instance.setAutoInitEnabled(false);
            // A timeout cannot cancel native deletion; keep B queued until it settles.
            // ignore: deprecated_member_use
            await FirebaseMessaging.instance.deleteToken();
            await preferences.remove('notification_token_retired');
          }
          if (inactive ||
              !state.ready ||
              generation != _generation ||
              _disposed) {
            return;
          }
          await FirebaseMessaging.instance.setAutoInitEnabled(true);
          // ignore: deprecated_member_use
          final token = await FirebaseMessaging.instance.getToken().timeout(
            const Duration(seconds: 10),
          );
          if (!_disposed &&
              generation == _generation &&
              state.ready &&
              token != null) {
            await state.service!.registerNotificationDevice(token, 'android');
            pushError = null;
          }
        })
        .catchError((Object _) {
          if (!_disposed && generation == _generation) {
            pushError = _copy.noticePushRegisterError;
          }
        })
        .whenComplete(_notify);
  }

  Future<void> _initializePush() async {
    try {
      await Firebase.initializeApp();
      if (_disposed) return;
      // HTTP v1 targets registration tokens. Keep the compatible token API
      // until the server moves to the separate FID delivery API.
      // ignore: deprecated_member_use
      _tokens = FirebaseMessaging.instance.onTokenRefresh.listen((_) {
        // Share the registration queue with logout so late work cannot remove B's token.
        _enqueuePush(_generation);
      });
      _messages = FirebaseMessaging.onMessage.listen((message) {
        final notice = pushNoticeFor(message.data, state.accountId);
        if (notice != null &&
            state.ready &&
            !state.guest &&
            state.accountId != null &&
            permissionGranted &&
            state.notificationsEnabled &&
            _owner == state.accountId) {
          final epoch = state.accountEpoch;
          inboxRevision++;
          _pushRevision++;
          _pushUnread = notice.unreadCount;
          _badgeCount = notice.unreadCount;
          _badgeQueue = _badgeQueue
              .then((_) async {
                if (_disposed || !state.isCurrent(epoch)) return;
                await _ownerWrites;
                if (_disposed || !state.isCurrent(epoch)) return;
                await showPushNotice(
                  _local,
                  notice,
                  locale: state.locale,
                  owner: state.accountId,
                );
              })
              .catchError((Object _) {
                error = _copy.noticeDisplayError;
                _badgeCount = null;
              });
          unawaited(
            _badgeQueue
                .then((_) {
                  if (!_disposed && state.isCurrent(epoch)) refreshInbox();
                })
                .catchError((Object _) {
                  error = _copy.noticeDisplayError;
                  _notify();
                }),
          );
        }
      });
      _opened = FirebaseMessaging.onMessageOpenedApp.listen((message) {
        final notice = pushNoticeFor(message.data, state.accountId);
        if (notice != null) {
          unawaited(
            _open(
              notice.route,
              consumeInbox: true,
              notificationId: notice.silent ? null : notice.notificationId,
            ),
          );
        }
      });
      final initial = await FirebaseMessaging.instance
          .getInitialMessage()
          .timeout(const Duration(seconds: 10));
      if (_disposed) {
        await _tokens?.cancel();
        await _messages?.cancel();
        await _opened?.cancel();
        return;
      }
      if (initial != null) {
        final notice = pushNoticeFor(initial.data, state.accountId);
        if (notice != null) {
          unawaited(
            _open(
              notice.route,
              consumeInbox: true,
              notificationId: notice.silent ? null : notice.notificationId,
            ),
          );
        }
      }
      pushReady = true;
    } catch (_) {
      await _tokens?.cancel();
      await _messages?.cancel();
      await _opened?.cancel();
      pushReady = false;
      pushError = _copy.noticePushInitializeError;
    }
  }

  Future<bool> requestPermission({bool exactAlarm = false}) async {
    if (!supported) return false;
    await initialize();
    final android = _local
        .resolvePlatformSpecificImplementation<
          AndroidFlutterLocalNotificationsPlugin
        >()!;
    permissionGranted = await android.requestNotificationsPermission() ?? false;
    if (permissionGranted &&
        exactAlarm &&
        !(await android.canScheduleExactNotifications() ?? false)) {
      await android.requestExactAlarmsPermission();
    }
    exact = await android.canScheduleExactNotifications() ?? false;
    _notify();
    return permissionGranted;
  }

  void refresh() {
    if (_inboxEpoch != state.accountEpoch) {
      _inboxEpoch = state.accountEpoch;
      _undoDelete?.call();
      _inboxGeneration++;
      inbox = [];
      inboxTotal = null;
      _unread = null;
      _pushUnread = null;
      inboxLoading = false;
      deleting = false;
      _inboxLoadedAt = null;
      _badgeCount = null;
      _reloadInbox = false;
      _mutationsInFlight = 0;
      _mutationRevision++;
      _notify();
    }
    if (_foreground && state.ready && !state.guest) unawaited(loadInbox());
    if (!supported || !state.persisted || _disposed) return;
    final signature =
        '${state.accountId}:${state.ready}:${state.guest}:${state.notificationsEnabled}:${state.locale.languageCode}:${jsonEncode(state.studyReminder.toJson())}';
    if (signature == _signature) return;
    _signature = signature;
    final generation = ++_generation;
    // Logout sets ready=false before this listener runs. Token deletion must still run.
    if (state.accountId == null || state.guest || !state.notificationsEnabled) {
      _enqueuePush(generation);
    }
    final activeOwner = state.notificationsEnabled && !state.guest
        ? state.accountId
        : null;
    if (activeOwner == null) _badgeCount = null;
    // Persist ownership independently of network operations so a background
    // message cannot display for an account that just logged out offline.
    _ownerWrites = _ownerWrites
        .then((_) async {
          final preferences = await SharedPreferences.getInstance();
          final previous = preferences.getString('notification_owner');
          if (previous != null && previous != activeOwner) {
            // Retry failed/offline FCM deletion before registering the next account.
            await preferences.setBool('notification_token_retired', true);
          }
          if (activeOwner == null) {
            await preferences.remove('notification_owner');
          } else {
            await preferences.setString('notification_owner', activeOwner);
          }
          if (previous != activeOwner) await _local.cancelAll();
        })
        .catchError((Object _) {
          error = _copy.noticeUpdateError;
        });
    _queue = _queue.then((_) async {
      if (generation != _generation || _disposed) return;
      try {
        await _ownerWrites;
        await initialize();
        if (generation != _generation || _disposed) return;
        if (_owner != state.accountId ||
            !state.notificationsEnabled ||
            state.guest) {
          await _local.cancelAll();
          scheduledReminderCount = 0;
          nextReminder = null;
        }
        _owner = state.accountId;
        if (!state.ready ||
            state.accountId == null ||
            state.guest ||
            !state.notificationsEnabled) {
          return;
        }
        timezone = state.studyReminder.timezone;
        try {
          tz.getLocation(timezone);
        } catch (_) {
          timezone = 'Asia/Ho_Chi_Minh';
        }
        tz.setLocalLocation(tz.getLocation(timezone));
        final android = _local
            .resolvePlatformSpecificImplementation<
              AndroidFlutterLocalNotificationsPlugin
            >()!;
        permissionGranted = await android.areNotificationsEnabled() ?? false;
        exact = await android.canScheduleExactNotifications() ?? false;
        if (!permissionGranted) {
          scheduledReminderCount = 0;
          nextReminder = null;
          return;
        }
        try {
          final status = await _settings.invokeMapMethod<String, dynamic>(
            'status',
          );
          reminderChannelBlocked = status?['channelBlocked'] == true;
        } on MissingPluginException {
          /* Older Android host; permission UI still works. */
        }
        final reminder = state.studyReminder;
        final days = reminder.enabled && !reminder.inQuietHours
            ? reminder.weekdays.toSet()
            : <int>{};
        final preferences = await SharedPreferences.getInstance();
        final completionKey = 'signvoice_goal_completed:${state.accountId}';
        var completedDate = preferences.getString(completionKey);
        if (reminder.enabled) {
          try {
            final response = await state.service!.api.get(
              '/learning/retention',
            );
            if (generation != _generation || _disposed) return;
            final data = response['data'] as Map;
            if (data['dailyGoalCompleted'] == true) {
              completedDate = '${data['date']}';
              await preferences.setString(completionKey, completedDate);
            } else {
              completedDate = null;
              await preferences.remove(completionKey);
            }
          } catch (_) {
            /* Keep the last acknowledged completion offline. */
          }
        }
        if (generation != _generation || _disposed) return;
        final plan = jsonEncode([
          'APPBADGE-weekly',
          state.accountId,
          state.locale.languageCode,
          reminder.toJson(),
          timezone,
          exact,
          completedDate,
        ]);
        final pending = await _local.pendingNotificationRequests();
        final installed = pending
            .where((item) => item.id >= 7101 && item.id <= 7107)
            .map((item) => item.id - 7100)
            .toSet();
        final unchanged =
            preferences.getString('signvoice_alarm_plan') == plan &&
            installed.length == days.length &&
            installed.containsAll(days);
        // Do not cancel an unchanged alarm on resume: an inexact alarm may still
        // be waiting for Android to deliver it after its requested minute.
        if (!unchanged) {
          // Follow the current device timezone when the user travels.
          for (final weekday in days) {
            if (generation != _generation || _disposed) return;
            await _local.cancel(id: 7100 + weekday);
            if (generation != _generation || _disposed) return;
            final now = tz.TZDateTime.now(tz.local);
            final date = reminder.nextForDay(
              weekday,
              now,
              completedDate: completedDate,
            );
            final today =
                '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
            if (completedDate == today && weekday == now.weekday) {
              await scheduleDeferredStudyReminder(
                7100 + weekday,
                date,
                exact,
                _copy,
              );
              continue;
            }
            await _local.zonedSchedule(
              id: 7100 + weekday,
              title: _copy.noticeReminderTitle,
              body: _copy.noticeReminderBody,
              scheduledDate: date,
              notificationDetails: NotificationDetails(
                android: AndroidNotificationDetails(
                  'signvoice_study_v2',
                  _copy.noticeStudyChannel,
                  channelShowBadge: false,
                  channelDescription: _copy.noticeStudyChannelDescription,
                  icon: 'ic_stat_study',
                  importance: Importance.high,
                ),
              ),
              androidScheduleMode: exact
                  ? AndroidScheduleMode.exactAllowWhileIdle
                  : AndroidScheduleMode.inexactAllowWhileIdle,
              matchDateTimeComponents: DateTimeComponents.dayOfWeekAndTime,
              payload: '/learn?tab=1',
            );
          }
          for (var weekday = 1; weekday <= 7; weekday++) {
            if (!days.contains(weekday)) {
              await _local.cancel(id: 7100 + weekday);
            }
          }
          final actual = (await _local.pendingNotificationRequests())
              .where((item) => item.id >= 7101 && item.id <= 7107)
              .map((item) => item.id - 7100)
              .toSet();
          if (actual.length != days.length || !actual.containsAll(days)) {
            throw StateError(_copy.noticeScheduleMissing);
          }
          await preferences.setString('signvoice_alarm_plan', plan);
        }
        await android.deleteNotificationChannel(channelId: 'signvoice_study');
        scheduledReminderCount = days.length;
        final upcoming =
            days
                .map(
                  (day) => reminder.nextForDay(
                    day,
                    tz.TZDateTime.now(tz.local),
                    completedDate: completedDate,
                  ),
                )
                .toList()
              ..sort();
        nextReminder = upcoming.firstOrNull;
      } catch (_) {
        error = _copy.noticeScheduleError;
      } finally {
        if (generation == _generation && !_disposed) _enqueuePush(generation);
        _notify();
      }
    });
  }

  Future<void> retry({bool waitForPush = false}) async {
    error = null;
    if (supported && state.persisted && !_disposed) {
      try {
        await initialize();
      } catch (_) {
        error = _copy.noticeInitializeError;
      }
      _signature = null;
      refresh();
      await _queue;
      if (waitForPush) await _pushQueue;
    }
    _notify();
  }

  Future<void> testReminder() async {
    if (!await requestPermission()) {
      throw StateError(_copy.noticePermissionRequired);
    }
    await _local.show(
      id: 7099,
      title: _copy.noticeTestTitle,
      body: _copy.noticeTestBody,
      notificationDetails: NotificationDetails(
        android: AndroidNotificationDetails(
          'signvoice_study_v2',
          _copy.noticeStudyChannel,
          channelShowBadge: false,
          icon: 'ic_stat_study',
          importance: Importance.high,
        ),
      ),
      payload: '/learn?tab=1',
    );
  }

  Future<void> testScheduledReminder() async {
    if (!await requestPermission(exactAlarm: true)) {
      throw StateError(_copy.noticePermissionRequired);
    }
    await _local.zonedSchedule(
      id: 7098,
      title: _copy.noticeScheduleTestTitle,
      body: _copy.noticeScheduleTestBody,
      scheduledDate: tz.TZDateTime.now(tz.local)
          .add(const Duration(minutes: 1)),
      notificationDetails: NotificationDetails(
        android: AndroidNotificationDetails(
          'signvoice_study_v2',
          _copy.noticeStudyChannel,
          channelShowBadge: false,
          icon: 'ic_stat_study',
          importance: Importance.high,
        ),
      ),
      androidScheduleMode: exact
          ? AndroidScheduleMode.exactAllowWhileIdle
          : AndroidScheduleMode.inexactAllowWhileIdle,
      payload: '/learn?tab=1',
    );
    if (!(await _local.pendingNotificationRequests()).any(
      (item) => item.id == 7098,
    )) {
      throw StateError(_copy.noticeTestScheduleMissing);
    }
  }

  @override
  void dispose() {
    _disposed = true;
    _undoDelete?.call();
    _inboxGeneration++;
    _generation++;
    state.removeListener(refresh);
    WidgetsBinding.instance.removeObserver(this);
    _learningChanges?.removeListener(_refreshLearning);
    _reminderTimer?.cancel();
    _tokens?.cancel();
    _messages?.cancel();
    _opened?.cancel();
    super.dispose();
  }
}
