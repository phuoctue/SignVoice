import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/features/learning/learning_widgets.dart';
import 'package:sign_voice/features/learning/topic_hierarchy.dart';
import 'package:sign_voice/services/admin/admin_workspace_service.dart';

import 'auth_fixtures.dart';
import 'v47_learning_performance_test.dart' show loadV47Fonts;

class _Catalog extends AdminWorkspaceService {
  _Catalog(this.image);
  final String image;
  @override
  Future<List<AdminRecord>> activeCategories() async => [
    {'_id': 'parent', 'name': 'Giao tiếp và câu hỏi', 'wordCount': 0},
    for (var i = 0; i < 3; i++)
      {
        '_id': 'child-$i',
        'parentId': 'parent',
        'name': 'Chào hỏi ${i + 1}',
        'wordCount': 10,
        'sortOrder': i,
        'imageUrl': i == 0 ? '' : image,
      },
  ];
}

void main() {
  setUpAll(loadV47Fonts);
  test('group avatar skips missing covers and uses stable category order', () {
    final groups = buildCategoryTree(
      decodeCategoryTreeNodes([
        {'_id': 'parent', 'name': 'Giao tiếp', 'wordCount': 0},
        {
          '_id': 'one',
          'parentId': 'parent',
          'name': 'Một',
          'wordCount': 10,
          'sortOrder': 1,
          'imageUrl': '',
        },
        {
          '_id': 'three',
          'parentId': 'parent',
          'name': 'Ba',
          'wordCount': 10,
          'sortOrder': 3,
          'imageUrl': '/third.jpg',
        },
        {
          '_id': 'two',
          'parentId': 'parent',
          'name': 'Hai',
          'wordCount': 10,
          'sortOrder': 2,
          'imageUrl': '/second.jpg',
        },
      ]),
      metaById: {
        'two': {'imageUrl': ''},
      },
    );
    expect(groups.single.imageUrl, '/second.jpg');

    final parentFallback = buildCategoryTree(
      decodeCategoryTreeNodes([
        {
          '_id': 'parent-direct',
          'name': 'Ăn uống',
          'wordCount': 0,
          'imageUrl': '/sign-media/${'a' * 64}-1.jpg',
        },
        {
          '_id': 'child-empty',
          'parentId': 'parent-direct',
          'name': 'Món ăn',
          'wordCount': 10,
          'sortOrder': 1,
          'imageUrl': '',
        },
      ]),
    );
    expect(parentFallback.single.imageUrl, '/sign-media/${'a' * 64}-1.jpg');
  });

  for (final scale in [1.0, 2.0]) {
    testWidgets('hub avatar fits 360x780 at text scale $scale', (tester) async {
      SharedPreferences.setMockInitialValues({});
      tester.view.physicalSize = const Size(360, 780);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final image =
          'data:image/jpeg;base64,${base64Encode(File(const String.fromEnvironment('TOPICAV_IMAGE', defaultValue: 'apps/website/e2e/fixtures/sign.jpg')).readAsBytesSync())}';
      final auth = await authenticatedProvider();
      final state = AppState()
        ..bindAccount(auth.user!.id, asGuest: false)
        ..fontScale = scale;
      addTearDown(auth.dispose);
      addTearDown(state.dispose);
      addTearDown(() => tester.pumpWidget(const SizedBox.shrink()));
      final boundary = GlobalKey();
      await tester.pumpWidget(
        RepaintBoundary(
          key: boundary,
          child: SignVoiceApp(
            auth: auth,
            state: state,
            initialScreen: 'S22',
            adminService: _Catalog(image),
            learningService: DemoLearningService(),
          ),
        ),
      );
      await tester.pumpAndSettle();
      final group = find.byKey(const ValueKey('hub-tree-group-parent'));
      await tester.scrollUntilVisible(
        group,
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.pumpAndSettle();
      final avatar = find.descendant(
        of: group,
        matching: find.byType(SignPhoto),
      );
      expect(avatar, findsOneWidget);
      expect(tester.widget<SignPhoto>(avatar).source, image);
      expect(tester.getSize(avatar), const Size(48, 48));
      for (final element in find.byType(Image).evaluate()) {
        await tester.runAsync(() => precacheImage((element.widget as Image).image, element));
      }
      await tester.pumpAndSettle();
      expect(tester.widget<RawImage>(find.descendant(of: avatar, matching: find.byType(RawImage))).image, isNotNull);
      expect(tester.takeException(), isNull);
      if (const bool.fromEnvironment('TOPICAV_CAPTURE')) {
        await tester.runAsync(() async {
          final render =
              boundary.currentContext!.findRenderObject()!
                  as RenderRepaintBoundary;
          final raster = await render.toImage();
          final bytes = await raster.toByteData(format: ui.ImageByteFormat.png);
          raster.dispose();
          await File('E:/WorkSpace/SignVoice/Image/TOPICAV-app-$scale.png')
              .writeAsBytes(bytes!.buffer.asUint8List());
        });
      }
    });
  }
}
