import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/app.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/features/learning/learning_card_sliver.dart';
import 'package:sign_voice/services/admin/admin_workspace_service.dart';
import 'package:sign_voice/services/learning/learning_service.dart';

import 'auth_fixtures.dart';

class _Catalog extends AdminWorkspaceService {
  @override
  Future<List<AdminRecord>> activeCategories() async => [
    {'_id': 'parent', 'name': 'Giao tiếp', 'wordCount': 0},
    for (var i = 0; i < 320; i++)
      {
        '_id': 'topic-$i',
        'parentId': 'parent',
        'name': 'Giao tiếp: Chủ đề $i',
        'wordCount': 12,
        'sortOrder': i,
      },
  ];
}

class _Words extends DemoLearningService {
  @override
  Future<LearningPage> topic(
    String id, {
    int page = 1,
    String stage = 'ALL',
    String? assignmentId,
  }) async => LearningPage(
    items: [
      for (var i = 0; i < 3600; i++)
        {'_id': 'word-$i', 'word': 'Ký hiệu $i', 'stage': 'LEARNING'},
    ],
    total: 3600,
    pageSize: 3600,
    topic: {'name': 'Giao tiếp'},
  );
}

bool _fontsLoaded = false;

Future<void> loadV47Fonts() async {
  if (_fontsLoaded) return;
  var directory = File(Platform.resolvedExecutable).parent;
  while (directory.parent.path != directory.path) {
    final fonts = Directory('${directory.path}/material_fonts');
    if (fonts.existsSync()) {
      final loaders = [
        for (final family in ['Roboto', 'Ahem', 'FlutterTest', 'Segoe UI'])
          FontLoader(family),
      ];
      for (final weight in ['regular', 'medium', 'bold']) {
        final font = File('${fonts.path}/roboto-$weight.ttf');
        if (font.existsSync()) {
          final bytes = ByteData.sublistView(await font.readAsBytes());
          for (final loader in loaders) {
            loader.addFont(Future.value(bytes));
          }
        }
      }
      await Future.wait(loaders.map((loader) => loader.load()));
      final icons = File('${fonts.path}/materialicons-regular.otf');
      if (icons.existsSync()) {
        await (FontLoader('MaterialIcons')..addFont(
              Future.value(ByteData.sublistView(await icons.readAsBytes())),
            ))
            .load();
      }
      _fontsLoaded = true;
      break;
    }
    directory = directory.parent;
  }
}

void main() {
  setUpAll(loadV47Fonts);
  setUp(() => SharedPreferences.setMockInitialValues({}));
  testWidgets('lazy rows use columns on wide layouts and stack at 2x text', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(960, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    var scale = 1.0;
    late StateSetter update;
    await tester.pumpWidget(
      MaterialApp(
        home: StatefulBuilder(
          builder: (context, setState) {
            update = setState;
            return MediaQuery(
              data: MediaQuery.of(context)
                  .copyWith(textScaler: TextScaler.linear(scale)),
              child: CustomScrollView(
                slivers: [
                  LearningCardSliver(
                    itemCount: 320,
                    preferDesktop: true,
                    itemBuilder: (context, index) => Container(
                      key: ValueKey('row-$index'),
                      constraints: const BoxConstraints(minHeight: 100),
                      child: Text(
                        'Chủ đề $index, nội dung có chiều cao thay đổi theo cỡ chữ',
                      ),
                    ),
                  ),
                ],
              ),
            );
          },
        ),
      ),
    );
    expect(
      tester.getRect(find.byKey(const ValueKey('row-1'))).left,
      greaterThan(tester.getRect(find.byKey(const ValueKey('row-0'))).right),
    );
    update(() => scale = 2);
    await tester.pump();
    expect(
      tester.getRect(find.byKey(const ValueKey('row-1'))).top,
      greaterThan(tester.getRect(find.byKey(const ValueKey('row-0'))).bottom),
    );
    expect(tester.takeException(), isNull);
  });
  for (final kind in ['topics', 'words', 'hub']) {
    final parent = kind == 'topics';
    final prefix = kind == 'hub'
        ? 'hub-tree-child-'
        : parent
        ? 'parent-child-'
        : 'learning-word-';
    for (final scale in [1.0, 2.0]) {
      testWidgets('${kind == 'words' ? 3600 : 320} $kind at scale $scale', (
        tester,
      ) async {
        tester.view.physicalSize = const Size(360, 800);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        final auth = await authenticatedProvider();
        final state = AppState()
          ..bindAccount(auth.user!.id, asGuest: false)
          ..themeMode = scale == 1 ? ThemeMode.light : ThemeMode.dark
          ..fontScale = scale;
        addTearDown(auth.dispose);
        addTearDown(state.dispose);
        addTearDown(() => tester.pumpWidget(const SizedBox.shrink()));
        final boundary = GlobalKey();
        var cardBuilds = 0;
        final oldObserver = debugOnRebuildDirtyWidget;
        debugOnRebuildDirtyWidget = (element, builtOnce) {
          oldObserver?.call(element, builtOnce);
          final key = element.widget.key;
          if (key is ValueKey<String> && key.value.startsWith(prefix)) {
            cardBuilds++;
          }
        };
        addTearDown(() => debugOnRebuildDirtyWidget = oldObserver);
        final watch = Stopwatch()..start();
        await tester.pumpWidget(
          RepaintBoundary(
            key: boundary,
            child: SignVoiceApp(
              key: UniqueKey(),
              auth: auth,
              state: state,
              initialScreen: kind == 'hub'
                  ? 'S22'
                  : '/learn/topic/${parent ? 'parent' : 'words'}',
              adminService: _Catalog(),
              learningService: _Words(),
            ),
          ),
        );
        await tester.pumpAndSettle();
        if (kind == 'hub') {
          await tester.scrollUntilVisible(
            find.byType(TextField),
            200,
            scrollable: find.byType(Scrollable).first,
          );
          await tester.enterText(find.byType(TextField).first, 'Giao tiếp');
          await tester.pumpAndSettle();
        }
        final firstCard = find.byKey(
          ValueKey(
            kind == 'hub'
                ? 'hub-tree-child-topic-0'
                : parent
                ? 'parent-child-topic-0'
                : 'learning-word-word-0',
          ),
        );
        await tester.scrollUntilVisible(
          firstCard,
          240,
          scrollable: find.byType(Scrollable).first,
        );
        await tester.pumpAndSettle();
        watch.stop();
        final cards = find
            .byWidgetPredicate(
              (w) =>
                  w.key is ValueKey<String> &&
                  (w.key as ValueKey<String>).value.startsWith(prefix),
            )
            .evaluate()
            .length;
        final beforeRebuild = cardBuilds;
        for (final element
            in find
                .byWidgetPredicate(
                  (w) =>
                      w.key is ValueKey<String> &&
                      (w.key as ValueKey<String>).value.startsWith(prefix),
                )
                .evaluate()) {
          element.markNeedsBuild();
        }
        final rebuildWatch = Stopwatch()..start();
        await tester.pump();
        rebuildWatch.stop();
        // Diagnostic wall time includes test binding/layout, not Android frame time.
        debugPrint(
          'V47 $kind scale=$scale mountedCards=$cards cardBuilds=$cardBuilds rebuilds=${cardBuilds - beforeRebuild} rebuildFrameUs=${rebuildWatch.elapsedMicroseconds} settleUs=${watch.elapsedMicroseconds}',
        );
        expect(tester.takeException(), isNull);
        expect(cards, inExclusiveRange(0, 20));
        expect(
          MediaQuery.textScalerOf(tester.element(firstCard)).scale(1),
          scale,
        );
        if (const bool.fromEnvironment('V47_CAPTURE')) {
          await tester.runAsync(() async {
            final render =
                boundary.currentContext!.findRenderObject()!
                    as RenderRepaintBoundary;
            final image = await render.toImage(pixelRatio: 2);
            final bytes = await image.toByteData(
              format: ui.ImageByteFormat.png,
            );
            image.dispose();
            final file = File(
              'E:/WorkSpace/SignVoice/Image/V47-$kind-$scale.png',
            );
            await file.parent.create(recursive: true);
            await file.writeAsBytes(bytes!.buffer.asUint8List());
          });
        }
        await tester.pumpWidget(const SizedBox.shrink());
      });
    }
  }
}
