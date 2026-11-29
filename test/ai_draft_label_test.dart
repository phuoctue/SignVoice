import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/learning_widgets.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/models/dictionary_entry_model.dart';

void main() {
  const label = 'Nghĩa tham khảo (soạn bằng AI, đang chờ biên tập)';
  test('learning page retains optional content source', () {
    final page = LearningPage.fromJson({
      'items': [
        {'contentSource': 'AI_DRAFT'},
        {'contentSource': 'HUMAN'},
        <String, dynamic>{},
      ],
    });
    expect(page.items.map((e) => e['contentSource']), [
      'AI_DRAFT',
      'HUMAN',
      null,
    ]);
  });
  test('dictionary entry decodes optional content source', () {
    final json = <String, dynamic>{
      '_id': '1',
      'word': 'Ch\u00e0o',
      'definition': 'L\u1eddi ch\u00e0o',
      'videoUrl': '',
      'categoryId': '1',
      'status': 'PUBLISHED',
      'viewCount': 0,
      'favoriteCount': 0,
      'createdBy': '1',
      'createdAt': '2026-01-01T00:00:00Z',
      'updatedAt': '2026-01-01T00:00:00Z',
    };
    for (final source in ['AI_DRAFT', 'HUMAN', null]) {
      final data = {...json, 'contentSource': source};
      if (source == null) data.remove('contentSource');
      expect(DictionaryEntryModel.fromJson(data).contentSource, source);
    }
  });
  testWidgets('learning meaning labels only AI drafts, including large text', (
    tester,
  ) async {
    for (final source in ['AI_DRAFT', 'HUMAN', null]) {
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: MediaQuery(
                data: const MediaQueryData(textScaler: TextScaler.linear(2)),
                child: LearningWordContent({
                  'word': 'Chào',
                  'definition': 'Lời chào',
                  'contentSource': source,
                }),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(
        find.text(label, skipOffstage: false),
        source == 'AI_DRAFT' ? findsOneWidget : findsNothing,
      );
      if (source == 'AI_DRAFT') {
        final semantics = tester.ensureSemantics();
        expect(
          tester.getSemantics(find.text(label)),
          matchesSemantics(label: label),
        );
        semantics.dispose();
      }
      expect(tester.takeException(), isNull);
    }
  });
}
