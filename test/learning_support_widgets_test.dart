import 'dart:async';

import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_voice/features/learning/learning_assistant_card.dart';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/learning_support_widgets.dart';

void main() {
  testWidgets('V142 card opens once and remembers collapse', (tester) async {
    SharedPreferences.setMockInitialValues({});
    Widget app() => MaterialApp(
      home: Scaffold(
        body: LearningAssistantCard(
          load: () async => {
            'actions': <Map<String, dynamic>>[],
            'weekly': {'text': 'Tuần này đã học 3/35 từ.', 'source': 'rules'},
          },
          onAction: (_) async {},
        ),
      ),
    );
    await tester.pumpWidget(app());
    await tester.pumpAndSettle();
    expect(find.text('Tuần này'), findsOneWidget);
    await tester.tap(find.text('Trợ lý học tập'));
    await tester.pumpAndSettle();
    expect(find.text('Tuần này'), findsNothing);
    expect(
      (await SharedPreferences.getInstance()).getBool(
        'signvoice.assistant.expanded',
      ),
      false,
    );
    await tester.pumpWidget(const SizedBox());
    await tester.pumpWidget(app());
    await tester.pumpAndSettle();
    expect(find.text('Tuần này'), findsNothing);
    await tester.tap(find.text('Trợ lý học tập'));
    await tester.pumpAndSettle();
    expect(find.text('Tuần này'), findsOneWidget);
  });

  testWidgets(
    'advice loads without blocking and falls back from measured reason',
    (tester) async {
      final pending = Completer<Map<String, dynamic>>();
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.dark(),
          home: Scaffold(
            body: LearningAttemptAdvice(
              word: 'Chào',
              reasons: const ['LOW_FPS'],
              loader: (_, body) {
                expect(body.keys, containsAll(['word', 'reasons']));
                expect(body.containsKey('landmarks'), false);
                return pending.future;
              },
            ),
          ),
        ),
      );
      expect(find.text('Lời khuyên'), findsOneWidget);
      expect(find.byType(LinearProgressIndicator), findsOneWidget);
      pending.completeError(Exception('offline'));
      await tester.pump();
      await tester.pump();
      expect(find.text('Gợi ý theo dữ liệu'), findsOneWidget);
      expect(find.textContaining('khung hình'), findsOneWidget);
    },
  );
  testWidgets('tutor bottom sheet supports suggestions and free question cap', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData.dark(),
        home: Scaffold(
          body: SignTutorButton(
            entryId: 'entry',
            word: 'Chào',
            loader: (path, body) async => {
              'text': 'Lời chào khi gặp nhau.',
              'source': 'rules',
            },
          ),
        ),
      ),
    );
    await tester.tap(find.text('Hỏi trợ lý'));
    await tester.pumpAndSettle();
    expect(find.text('Cho ví dụ câu dùng từ này'), findsOneWidget);
    expect(tester.widget<TextField>(find.byType(TextField)).maxLength, 200);
    await tester.tap(find.text('Từ này dùng khi nào?'));
    await tester.pumpAndSettle();
    expect(find.text('Lời chào khi gặp nhau.'), findsOneWidget);
  });
  testWidgets('mobile tutor keeps dictionary fallback when the network fails', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData.dark(),
        home: Scaffold(
          body: SignTutorButton(
            entryId: 'entry',
            word: 'Chào',
            example: 'Em chào cô giáo.',
            loader: (_, _) async => throw Exception('offline'),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Hỏi trợ lý'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Cho ví dụ câu dùng từ này'));
    await tester.pumpAndSettle();
    expect(find.text('Em chào cô giáo.'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
