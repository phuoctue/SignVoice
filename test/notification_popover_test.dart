import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/services/notifications/notification_service.dart';
import 'package:sign_voice/widgets/notification_bell.dart';

class PopoverInbox extends NotificationService {
  PopoverInbox() : super(AppState(), onOpen: (_) {});
  bool failRead = false;
  int loads = 0;
  @override
  Future<void> loadInbox({bool force = false}) async {
    loads++;
  }

  @override
  Future<bool> markRead(Map<String, dynamic> item) async {
    if (failRead) return false;
    item['read'] = true;
    notifyListeners();
    return true;
  }

  void update() => notifyListeners();
}

void main() {
  late PopoverInbox inbox;
  setUp(() => inbox = PopoverInbox());
  tearDown(() {
    inbox.dispose();
    inbox.state.dispose();
  });
  Future<void> open(
    WidgetTester tester, {
    Size size = const Size(360, 800),
    double scale = 1,
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(
      ChangeNotifierProvider<NotificationService>.value(
        value: inbox,
        child: MaterialApp(
          theme: ThemeData.dark(),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context)
                .copyWith(textScaler: TextScaler.linear(scale)),
            child: child!,
          ),
          routes: {
            '/notifications': (_) =>
                const Scaffold(body: Text('Full inbox route')),
            '/learn?tab=1': (_) => const Scaffold(body: Text('Learning route')),
            '/rewards': (_) => const Scaffold(body: Text('Rewards route')),
          },
          home: Scaffold(
            appBar: AppBar(actions: const [NotificationBell()]),
            body: const Text('Trang hiện tại'),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byType(NotificationBell));
    await tester.pump();
  }

  void addItem({String? route}) => inbox.inbox.add({
    '_id': 'one',
    'title': 'Đến giờ học rồi!',
    'body': 'Lịch học lúc 19:30',
    'kind': 'STUDY_REMINDER',
    'read': false,
    'route': route,
    'createdAt': DateTime.now()
        .subtract(const Duration(minutes: 5))
        .toIso8601String(),
  });

  testWidgets(
    'bell shows exact counts through 20, then red 20+, and hides at zero',
    (tester) async {
      for (var i = 0; i < 20; i++) {
        addItem();
      }
      await open(tester, scale: 2);
      expect(find.text('20'), findsOneWidget);
      final badge = tester.widget<Badge>(find.byType(Badge));
      expect(badge.backgroundColor, const Color(0xFFB3261E));
      addItem();
      inbox.update();
      await tester.pump();
      expect(find.text('20+'), findsOneWidget);
      inbox.inbox.clear();
      inbox.update();
      await tester.pump();
      expect(tester.widget<Badge>(find.byType(Badge)).isLabelVisible, false);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('empty panel anchors under bell and dismisses outside and back', (
    tester,
  ) async {
    await open(tester);
    await tester.pumpAndSettle();
    expect(find.text('Chưa có thông báo'), findsOneWidget);
    final panel = tester.getRect(find.byType(NotificationInboxDialog));
    expect(panel.width, lessThanOrEqualTo(340));
    expect(panel.height, lessThanOrEqualTo(480));
    expect(panel.left, greaterThanOrEqualTo(8));
    expect(panel.right, lessThanOrEqualTo(352));
    expect(
      panel.top,
      greaterThan(tester.getRect(find.byType(NotificationBell)).bottom),
    );
    expect(
      tester.getSize(find.byType(NotificationBell)).shortestSide,
      greaterThanOrEqualTo(48),
    );
    await tester.tapAt(const Offset(4, 700));
    await tester.pumpAndSettle();
    expect(find.byType(NotificationInboxDialog), findsNothing);
    await tester.tap(find.byType(NotificationBell));
    await tester.pumpAndSettle();
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.byType(NotificationInboxDialog), findsNothing);
  });
  testWidgets('compact rows and mark all update unread badge without closing', (
    tester,
  ) async {
    addItem();
    await open(tester);
    await tester.pumpAndSettle();
    expect(find.text('5 phút trước'), findsOneWidget);
    expect(tester.widget<Text>(find.text('Đến giờ học rồi!')).maxLines, 1);
    expect(tester.widget<Text>(find.text('Lịch học lúc 19:30')).maxLines, 2);
    await tester.tap(find.text('Đánh dấu đã đọc'));
    await tester.pumpAndSettle();
    expect(inbox.unreadCount, 0);
    expect(find.byType(NotificationInboxDialog), findsOneWidget);
  });
  testWidgets(
    'view all opens existing notifications route and keeps back stack',
    (tester) async {
      await open(tester);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Xem tất cả'));
      await tester.pumpAndSettle();
      expect(find.byType(NotificationInboxDialog), findsNothing);
      expect(find.text('Full inbox route'), findsOneWidget);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.text('Trang hiện tại'), findsOneWidget);
    },
  );
  testWidgets('item marks read then opens learning route with back', (
    tester,
  ) async {
    addItem(route: '/learn?tab=1');
    await open(tester);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Đến giờ học rồi!'));
    await tester.pumpAndSettle();
    expect(inbox.unreadCount, 0);
    expect(find.text('Learning route'), findsOneWidget);
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.text('Trang hiện tại'), findsOneWidget);
  });
  testWidgets('loading error retry and read failure give feedback', (
    tester,
  ) async {
    inbox.inboxLoading = true;
    await open(tester);
    await tester.pump(const Duration(milliseconds: 200));
    expect(find.byType(LinearProgressIndicator), findsOneWidget);
    inbox.inboxLoading = false;
    inbox.inboxError = 'Chưa tải được thông báo. Hãy thử lại.';
    inbox.update();
    await tester.pumpAndSettle();
    expect(find.text(inbox.inboxError!), findsOneWidget);
    final loads = inbox.loads;
    await tester.tap(find.text('Thử lại'));
    await tester.pump();
    expect(inbox.loads, loads + 1);
    inbox.inboxError = null;
    inbox.failRead = true;
    addItem();
    inbox.update();
    await tester.pumpAndSettle();
    await tester.tap(find.text('Đến giờ học rồi!'));
    await tester.pumpAndSettle();
    expect(find.byType(NotificationInboxDialog), findsOneWidget);
    expect(inbox.unreadCount, 1);
    expect(
      find.text('Chưa đánh dấu được thông báo. Hãy thử lại.'),
      findsOneWidget,
    );
  });
  testWidgets('small screen and large text keep footer visible', (
    tester,
  ) async {
    addItem();
    await open(tester, size: const Size(320, 480), scale: 2);
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    final panel = tester.getRect(find.byType(NotificationInboxDialog));
    expect(panel.width, lessThanOrEqualTo(304));
    expect(panel.height, lessThanOrEqualTo(288));
    expect(find.text('Xem tất cả').hitTestable(), findsOneWidget);
  });
  testWidgets('long inbox scrolls within sixty percent in landscape', (
    tester,
  ) async {
    for (var i = 0; i < 20; i++) {
      addItem();
    }
    await open(tester, size: const Size(800, 360));
    await tester.pumpAndSettle();
    final panel = tester.getRect(find.byType(NotificationInboxDialog));
    expect(panel.width, 340);
    expect(panel.height, lessThanOrEqualTo(216));
    expect(panel.bottom, lessThanOrEqualTo(352));
    expect(find.text('Xem tất cả').hitTestable(), findsOneWidget);
    await tester.drag(find.byType(ListView), const Offset(0, -200));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });
  testWidgets('reward item follows the full inbox route allowlist', (
    tester,
  ) async {
    addItem(route: '/rewards');
    await open(tester);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Đến giờ học rồi!'));
    await tester.pumpAndSettle();
    expect(inbox.unreadCount, 0);
    expect(find.text('Rewards route'), findsOneWidget);
  });
  testWidgets('mark all failure preserves unread state and allows retry', (
    tester,
  ) async {
    addItem();
    inbox.failRead = true;
    await open(tester);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Đánh dấu đã đọc'));
    await tester.pumpAndSettle();
    expect(inbox.unreadCount, 1);
    expect(
      find.text('Chưa đánh dấu được thông báo. Hãy thử lại.'),
      findsOneWidget,
    );
    inbox.failRead = false;
    await tester.tap(find.text('Đánh dấu đã đọc'));
    await tester.pumpAndSettle();
    expect(inbox.unreadCount, 0);
  });
}
