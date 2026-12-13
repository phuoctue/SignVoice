import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/learning_notebook_models.dart';
import 'package:sign_voice/features/learning/mistakes_screen.dart';
import 'package:sign_voice/features/learning/practice_model.dart';
import 'package:sign_voice/features/learning/topic_practice_screen.dart';
import 'package:sign_voice/l10n/l10n.dart';
import 'package:sign_voice/services/api/api_exception.dart';

import 'learning_notebook_decoder_test.dart' show notebookPracticeFixture;
import 'learning_notebook_widget_test.dart' show NotebookService, wordFixture;

String wordId(int index) => (index + 1).toRadixString(16).padLeft(24, '0');

class SelectionService extends NotebookService {
  int wordCount = 5;
  bool failPractice = false, failLoad = false;
  Completer<PracticeSession>? practiceGate;
  final calls = <({List<String> ids, int limit})>[];

  @override
  Future<MistakesPage> mistakes({int page = 1}) async {
    pages.add(page);
    if (failLoad) throw const FormatException();
    return MistakesPage.decode({
      'windowDays': 90,
      'items': List.generate(wordCount, (index) {
        final id = wordId(index + (page - 1) * 20);
        return wordFixture()
          ..['_id'] = id
          ..['entryId'] = id
          ..['word'] = 'Từ ${index + 1}';
      }),
      'counts': {
        'total': 20 + wordCount,
        'unresolved': 20 + wordCount,
        'resolved': 0,
      },
      'pagination': {
        'page': page,
        'pageSize': 20,
        'total': 20 + wordCount,
        'totalPages': 2,
      },
    });
  }

  PracticeSession session() {
    final json = notebookPracticeFixture();
    final question = (json['questions'] as List).single as Map;
    question['direction'] = 'VIDEO_TO_MEANING';
    question['prompt'] = {'videoUrl': ''};
    question['options'] = List.generate(
      4,
      (i) => {'optionId': 'option-$i', 'label': 'Nghĩa $i'},
    );
    return PracticeSession.fromJson(json);
  }

  @override
  Future<PracticeSession> startMistakesPractice({
    List<String>? entryIds,
    int limit = 10,
  }) async {
    calls.add((ids: List.of(entryIds!), limit: limit));
    if (failPractice) throw const FormatException();
    return practiceGate?.future ?? session();
  }

  @override
  Future<PracticeSession> getPracticeSession(String sessionId) async =>
      throw ApiException(message: 'Expired', statusCode: 410);
}

Future<void> pumpSelection(
  WidgetTester tester,
  SelectionService service, {
  String locale = 'vi',
  double scale = 1,
}) async {
  tester.view.physicalSize = const Size(360, 800);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  await tester.pumpWidget(
    MaterialApp(
      locale: Locale(locale),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context)
            .copyWith(textScaler: TextScaler.linear(scale)),
        child: child!,
      ),
      home: MistakesScreen(service: service),
    ),
  );
  await tester.pumpAndSettle();
}

Finder checkbox(int index) => find.byType(CheckboxListTile).at(index);

Future<void> tapSelection(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets(
    '2 of 5 IDs and limit survive navigation and new practice session',
    (tester) async {
      final service = SelectionService();
      await pumpSelection(tester, service);
      await tapSelection(tester, checkbox(1));
      await tapSelection(tester, checkbox(3));
      expect(find.text('Đã chọn 2 từ'), findsOneWidget);
      await tapSelection(tester, find.text('Luyện các từ đã chọn'));
      expect(service.calls.single.ids, [wordId(1), wordId(3)]);
      expect(service.calls.single.limit, 2);
      expect(
        tester
            .widget<TopicPracticeScreen>(find.byType(TopicPracticeScreen))
            .mistakesEntryIds,
        [wordId(1), wordId(3)],
      );
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pumpAndSettle();
      await tapSelection(tester, find.text('Tạo phiên mới'));
      expect(service.calls, hasLength(2));
      expect(service.calls.last.ids, service.calls.first.ids);
      expect(service.calls.last.limit, service.calls.first.limit);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'no selection sends all visible IDs; deselection restores fallback',
    (tester) async {
      final service = SelectionService();
      await pumpSelection(tester, service);
      await tapSelection(tester, checkbox(0));
      await tapSelection(tester, checkbox(0));
      await tapSelection(tester, find.text('Luyện các từ này'));
      expect(service.calls.single.ids, List.generate(5, wordId));
      expect(service.calls.single.limit, 5);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('page and filter changes clear selection', (tester) async {
    final service = SelectionService();
    await pumpSelection(tester, service);
    await tapSelection(tester, checkbox(0));
    await tapSelection(tester, find.text('Tất cả'));
    expect(tester.widget<CheckboxListTile>(checkbox(0)).value, isFalse);
    await tapSelection(tester, checkbox(1));
    await tapSelection(tester, find.text('Trang sau'));
    expect(service.pages, [1, 2]);
    expect(tester.widget<CheckboxListTile>(checkbox(1)).value, isFalse);
    await tapSelection(tester, find.text('Luyện các từ này'));
    expect(service.calls.single.ids, List.generate(5, (i) => wordId(i + 20)));
    expect(tester.takeException(), isNull);
  });

  testWidgets('network failures preserve selected IDs for retry', (
    tester,
  ) async {
    final service = SelectionService()..failPractice = true;
    await pumpSelection(tester, service);
    await tapSelection(tester, checkbox(2));
    await tapSelection(tester, find.text('Luyện các từ đã chọn'));
    expect(tester.widget<CheckboxListTile>(checkbox(2)).value, isTrue);
    service.failLoad = true;
    await tapSelection(tester, find.text('Tải lại sổ lỗi'));
    service.failLoad = false;
    await tapSelection(tester, find.text('Thử lại'));
    expect(tester.widget<CheckboxListTile>(checkbox(2)).value, isTrue);
    service.failPractice = false;
    await tapSelection(tester, find.text('Luyện các từ đã chọn'));
    expect(service.calls, hasLength(2));
    expect(service.calls.last.ids, [wordId(2)]);
    expect(service.calls.last.limit, 1);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'double tap creates one session and disables selection while opening',
    (tester) async {
      final service = SelectionService()
        ..practiceGate = Completer<PracticeSession>();
      await pumpSelection(tester, service);
      await tapSelection(tester, checkbox(0));
      final button = find.widgetWithText(FilledButton, 'Luyện các từ đã chọn');
      await tester.ensureVisible(button);
      await tester.tap(button);
      await tester.tap(button);
      await tester.pump();
      expect(service.calls, hasLength(1));
      expect(tester.widget<CheckboxListTile>(checkbox(0)).onChanged, isNull);
      service.practiceGate!.complete(service.session());
      await tester.pumpAndSettle();
      expect(find.byType(TopicPracticeScreen), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  for (final locale in ['vi', 'en']) {
    testWidgets('1/5 and 2/5 selection text is accurate in $locale', (
      tester,
    ) async {
      await pumpSelection(tester, SelectionService(), locale: locale);
      final pageDescription = find.textContaining(
        locale == 'vi'
            ? 'đang hiển thị trên trang này.'
            : 'shown on this page.',
      );
      final allWordsText = locale == 'vi'
          ? 'Luyện 5 từ đang hiển thị trên trang này.'
          : 'Practise the 5 words shown on this page.';
      expect(find.byType(CheckboxListTile), findsNWidgets(5));
      expect(find.text(allWordsText), findsOneWidget);
      await tapSelection(tester, checkbox(0));
      expect(
        find.text(locale == 'vi' ? 'Đã chọn 1 từ' : '1 word selected'),
        findsOneWidget,
      );
      expect(pageDescription, findsNothing);
      await tapSelection(tester, checkbox(1));
      expect(
        find.text(locale == 'vi' ? 'Đã chọn 2 từ' : '2 words selected'),
        findsOneWidget,
      );
      expect(pageDescription, findsNothing);
      await tapSelection(tester, checkbox(0));
      await tapSelection(tester, checkbox(1));
      expect(find.text(allWordsText), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('20 words at 200% text have labelled checkboxes in $locale', (
      tester,
    ) async {
      final service = SelectionService()..wordCount = 20;
      final semantics = tester.ensureSemantics();
      try {
        await pumpSelection(tester, service, locale: locale, scale: 2);
        expect(find.byType(CheckboxListTile), findsNWidgets(20));
        for (var i = 0; i < 20; i++) {
          await tapSelection(tester, checkbox(i));
          final label = locale == 'vi'
              ? 'Chọn Từ ${i + 1} để luyện'
              : 'Select Từ ${i + 1} to practise';
          expect(
            tester.getSemantics(checkbox(i)),
            isSemantics(
              label: label,
              hasEnabledState: true,
              isEnabled: true,
              isFocusable: true,
              hasTapAction: true,
            ),
          );
          expect(
            tester.getSemantics(
              find.descendant(of: checkbox(i), matching: find.byType(Checkbox)),
            ),
            isSemantics(hasCheckedState: true, isChecked: true),
          );
          expect(tester.takeException(), isNull);
        }
        await tapSelection(
          tester,
          find.text(
            locale == 'vi' ? 'Luyện các từ đã chọn' : 'Practise selected words',
          ),
        );
        expect(service.calls.single.ids, List.generate(20, wordId));
        expect(service.calls.single.limit, 20);
        expect(tester.takeException(), isNull);
      } finally {
        semantics.dispose();
      }
    });
  }
}
