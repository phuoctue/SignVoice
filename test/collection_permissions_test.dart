import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/collection_permissions.dart';
import 'package:sign_voice/l10n/app_localizations.dart';
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/services/learning/learning_service.dart';

class PermissionFixture extends LearningService {
  LearningRecord settings = {
    'allowSaveForLearning': true,
    'allowTeaching': true,
  };
  final patches = <LearningRecord>[];
  final reviews = <LearningRecord>[];
  int publishes = 0, saves = 0, sends = 0, reads = 0;
  bool allowed = false,
      own = false,
      fail = false,
      conflict = false,
      failPublish = false;
  String? publishErrorCode;
  LearningRecord? grant;
  Completer<void>? gate;
  final rows = <LearningRecord>[
    {
      'id': 'one',
      'teacherName': 'Người học',
      'kind': 'LEARN',
      'status': 'PENDING',
      'version': 2,
      'message': 'Xin học',
    },
    {
      'id': 'two',
      'teacherName': 'Giáo viên',
      'kind': 'TEACH',
      'status': 'PENDING',
      'version': 5,
    },
  ];
  @override
  Future<LearningRecord> collectionRead(
    String path, {
    int page = 1,
    String search = '',
  }) async => {
    'collection': {...settings},
  };
  @override
  Future<LearningRecord> updateCollectionPermissions(
    String id, {
    bool? allowSaveForLearning,
    bool? allowTeaching,
  }) async {
    final patch = <String, dynamic>{
      'allowSaveForLearning': ?allowSaveForLearning,
      'allowTeaching': ?allowTeaching,
    };
    if (patch.isNotEmpty) patches.add(patch);
    settings.addAll(patch);
    return {};
  }

  @override
  Future<LearningRecord> publishCollection(String id, bool enabled) async {
    publishes++;
    if (publishErrorCode != null) {
      throw ApiException(
        message: 'Publish failed',
        statusCode: 409,
        code: publishErrorCode,
      );
    }
    if (failPublish) throw ApiException(message: 'Publish failed');
    return {'discoveryRequested': enabled};
  }

  @override
  Future<LearningRecord> collectionPermissionStatus(String code) async {
    if (fail) throw ApiException(message: 'Offline');
    return {'own': own, 'allowed': allowed, 'grant': grant};
  }

  @override
  Future<LearningRecord> requestCollectionPermission(
    String code,
    String message,
  ) async {
    sends++;
    await gate?.future;
    if (fail) throw ApiException(message: 'Offline');
    grant = {'status': 'PENDING'};
    return grant!;
  }

  @override
  Future<LearningRecord> collectionPermissionRequests(
    String id, {
    int page = 1,
  }) async {
    reads++;
    if (fail) throw ApiException(message: 'Offline');
    return {
      'items': rows.map((row) => {...row}).toList(),
      'pages': 1,
    };
  }

  @override
  Future<LearningRecord> reviewCollectionPermission(
    String requestId,
    int version, {
    required bool approve,
  }) async {
    reviews.add({'id': requestId, 'version': version, 'approve': approve});
    await gate?.future;
    if (conflict) throw ApiException(message: 'Changed', statusCode: 409);
    rows.firstWhere((row) => row['id'] == requestId)['status'] = approve
        ? 'APPROVED'
        : 'REJECTED';
    return {};
  }
}

void main() {
  Future<void> mount(
    WidgetTester tester,
    Widget child, {
    bool dark = false,
    String locale = 'vi',
  }) async {
    tester.view.physicalSize = const Size(360, 780);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData(brightness: dark ? Brightness.dark : Brightness.light),
        locale: Locale(locale),
        supportedLocales: AppLocalizations.supportedLocales,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context)
              .copyWith(textScaler: TextScaler.linear(2)),
          child: child!,
        ),
        home: Scaffold(
          body: Builder(
            builder: (context) => Center(
              child: TextButton(
                onPressed: () => showDialog<void>(
                  context: context,
                  builder: (_) => child is CollectionLearningPermission
                      ? AlertDialog(
                          scrollable: true,
                          content: SizedBox(width: 420, child: child),
                        )
                      : child,
                ),
                child: const Text('Open'),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Open'));
    await tester.pumpAndSettle();
  }

  Future<void> tap(WidgetTester tester, String label) async {
    final target = find.text(label).last;
    await tester.ensureVisible(target);
    await tester.pumpAndSettle();
    await tester.tap(target);
    await tester.pumpAndSettle();
  }

  for (final dark in [false, true]) {
    testWidgets(
      'publish preserves true values and sends only changed field, dark=$dark',
      (tester) async {
        final service = PermissionFixture();
        await mount(
          tester,
          CollectionPublishDialog(
            id: 'id',
            initial: service.settings,
            service: service,
          ),
          dark: dark,
        );
        expect(find.text('Cho phép lưu về để học'), findsOneWidget);
        expect(
          tester
              .widget<SwitchListTile>(find.byType(SwitchListTile).first)
              .value,
          isTrue,
        );
        await tap(tester, 'Cho phép lưu về để học');
        await tap(tester, 'Đăng công khai');
        expect(service.patches, [
          {'allowSaveForLearning': false},
        ]);
        expect(service.settings['allowTeaching'], isTrue);
        expect(service.publishes, 1);
        expect(tester.takeException(), isNull);
      },
    );
  }
  testWidgets('publishing unchanged permissions never PATCHes', (tester) async {
    final service = PermissionFixture();
    await mount(
      tester,
      CollectionPublishDialog(
        id: 'id',
        initial: service.settings,
        service: service,
      ),
    );
    await tap(tester, 'Đăng công khai');
    expect(service.patches, isEmpty);
    expect(service.publishes, 1);
  });
  testWidgets(
    'permission changes elsewhere reload and require review before publishing',
    (tester) async {
      final service = PermissionFixture();
      await mount(
        tester,
        CollectionPublishDialog(
          id: 'id',
          initial: service.settings,
          service: service,
        ),
      );
      service.settings['allowTeaching'] = false;
      await tap(tester, 'Đăng công khai');
      expect(service.publishes, 0);
      expect(service.patches, isEmpty);
      expect(find.textContaining('Quyền đã thay đổi'), findsOneWidget);
      await tap(tester, 'Đăng công khai');
      expect(service.publishes, 1);
      expect(service.settings['allowTeaching'], isFalse);
    },
  );
  testWidgets(
    'failed publish can retry without resetting acknowledged permissions',
    (tester) async {
      final service = PermissionFixture()..failPublish = true;
      await mount(
        tester,
        CollectionPublishDialog(
          id: 'id',
          initial: service.settings,
          service: service,
        ),
      );
      await tap(tester, 'Cho phép dùng để dạy');
      await tap(tester, 'Đăng công khai');
      service.failPublish = false;
      await tap(tester, 'Đăng công khai');
      expect(service.patches, [
        {'allowTeaching': false},
      ]);
      expect(service.publishes, 2);
    },
  );
  for (final code in ['COLLECTION_EMPTY', 'COLLECTION_MODERATION_BLOCKED']) {
    for (final locale in ['vi', 'en']) {
      testWidgets('publish $code keeps saved permissions on retry, $locale', (
        tester,
      ) async {
        final service = PermissionFixture()..publishErrorCode = code;
        await mount(
          tester,
          CollectionPublishDialog(
            id: 'id',
            initial: service.settings,
            service: service,
          ),
          locale: locale,
        );
        final l10n = AppLocalizations.of(
          tester.element(find.byType(CollectionPublishDialog)),
        );
        await tap(tester, l10n.collectionAllowTeach);
        await tap(tester, l10n.restPublish);
        expect(service.patches, [
          {'allowTeaching': false},
        ]);
        expect(service.settings['allowTeaching'], isFalse);
        expect(
          find.text(
            code == 'COLLECTION_EMPTY'
                ? l10n.collectionPublishEmpty
                : l10n.collectionPublishModerationBlocked,
          ),
          findsOneWidget,
        );
        expect(find.text(l10n.collectionPermissionConflict), findsNothing);
        expect(find.byType(CollectionPublishDialog), findsOneWidget);
        expect(
          tester.widget<SwitchListTile>(find.byType(SwitchListTile).last).value,
          isFalse,
        );
        service.publishErrorCode = null;
        await tap(tester, l10n.restPublish);
        expect(service.patches, [
          {'allowTeaching': false},
        ]);
        expect(service.publishes, 2);
        expect(find.byType(CollectionPublishDialog), findsNothing);
        expect(tester.takeException(), isNull);
      });
    }
  }
  testWidgets('cancel publish leaves permissions untouched', (tester) async {
    final service = PermissionFixture();
    await mount(
      tester,
      CollectionPublishDialog(
        id: 'id',
        initial: service.settings,
        service: service,
      ),
    );
    await tap(tester, 'Cho phép dùng để dạy');
    await tap(tester, 'Để riêng tư');
    expect(service.patches, isEmpty);
    expect(service.publishes, 0);
  });
  testWidgets('English publish strings fit large text', (tester) async {
    final service = PermissionFixture();
    await mount(
      tester,
      CollectionPublishDialog(
        id: 'id',
        initial: service.settings,
        service: service,
      ),
      locale: 'en',
      dark: true,
    );
    expect(find.text('Allow use for teaching'), findsOneWidget);
    await tap(tester, 'Keep private');
    expect(tester.takeException(), isNull);
  });
  testWidgets(
    'learning request becomes pending then approved saving is enabled after refresh',
    (tester) async {
      final service = PermissionFixture();
      await mount(
        tester,
        CollectionLearningPermission(
          code: 'code',
          service: service,
          save: () async {
            service.saves++;
          },
        ),
      );
      await tap(tester, 'Xin lưu về để học');
      await tester.enterText(find.byType(TextField), 'Xin lưu');
      await tap(tester, 'Gửi yêu cầu');
      expect(service.sends, 1);
      expect(find.text('Đang chờ chủ bộ duyệt'), findsOneWidget);
      await tap(tester, 'Xin lưu về để học');
      expect(service.sends, 1);
      service.allowed = true;
      service.grant = {'status': 'APPROVED'};
      await tap(tester, 'Làm mới');
      await tap(tester, 'Lưu vào bộ sưu tập của tôi');
      expect(service.saves, 1);
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets('cooldown blocks reapplication; status error can retry', (
    tester,
  ) async {
    final service = PermissionFixture()
      ..grant = {
        'status': 'REJECTED',
        'retryAt': DateTime.now()
            .add(const Duration(hours: 1))
            .toIso8601String(),
      };
    await mount(
      tester,
      CollectionLearningPermission(
        code: 'code',
        service: service,
        save: () async {
          service.saves++;
        },
      ),
    );
    await tap(tester, 'Xin lưu về để học');
    expect(service.sends, 0);
    service.fail = true;
    await tap(tester, 'Làm mới');
    service.fail = false;
    service.allowed = true;
    await tap(tester, 'Làm mới');
    await tap(tester, 'Lưu vào bộ sưu tập của tôi');
    expect(service.saves, 1);
  });
  for (final approve in [true, false]) {
    testWidgets(
      'owner reviews ${approve ? 'approve' : 'decline'} using displayed version',
      (tester) async {
        final service = PermissionFixture();
        await mount(
          tester,
          CollectionRequestsDialog(id: 'id', service: service),
          dark: true,
        );
        expect(find.text('Lưu về để học'), findsOneWidget);
        final label = approve ? 'Đồng ý' : 'Từ chối';
        final target = find.text(label).first;
        await tester.ensureVisible(target);
        await tester.tap(target);
        await tester.pumpAndSettle();
        await tap(tester, 'Xác nhận');
        expect(service.reviews, [
          {'id': 'one', 'version': 2, 'approve': approve},
        ]);
        expect(service.reads, 2);
        expect(tester.takeException(), isNull);
      },
    );
  }
  testWidgets(
    'conflicting review reloads requests and shows conflict, empty and error can refresh',
    (tester) async {
      final service = PermissionFixture()..conflict = true;
      await mount(tester, CollectionRequestsDialog(id: 'id', service: service));
      await tester.ensureVisible(find.text('Đồng ý').first);
      await tester.tap(find.text('Đồng ý').first);
      await tester.pumpAndSettle();
      await tap(tester, 'Xác nhận');
      expect(find.textContaining('Yêu cầu đã thay đổi'), findsOneWidget);
      expect(service.reads, 2);
      service.rows.clear();
      await tap(tester, 'Làm mới');
      expect(find.text('Chưa có yêu cầu nào.'), findsOneWidget);
      service.fail = true;
      await tap(tester, 'Làm mới');
      expect(find.text('Chưa có yêu cầu nào.'), findsNothing);
      service.fail = false;
      await tap(tester, 'Làm mới');
      expect(find.text('Chưa có yêu cầu nào.'), findsOneWidget);
    },
  );
}
