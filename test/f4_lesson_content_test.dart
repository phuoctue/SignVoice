import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/topic_lesson_widgets.dart';

void main() {
  testWidgets('authored lesson sections show content and hide blank headings', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    Future<void> mount(Map<String, dynamic> word) => tester.pumpWidget(
      MaterialApp(
        theme: ThemeData.dark(),
        home: Scaffold(
          body: SingleChildScrollView(child: LessonDetailsCard(word: word)),
        ),
      ),
    );
    await mount({
      'learningGoal': 'Nhận biết lời chào',
      'socialUse': 'Chào người mới gặp',
      'instructionText': 'Quan sát và làm theo video',
    });
    for (final text in [
      'Mục tiêu',
      'Ứng dụng trong xã hội',
      'Hướng dẫn',
      'Nhận biết lời chào',
      'Chào người mới gặp',
      'Quan sát và làm theo video',
    ]) {
      expect(find.text(text), findsOneWidget);
    }
    await mount({'learningGoal': '  ', 'socialUse': '', 'instructionText': ''});
    for (final text in ['Mục tiêu', 'Ứng dụng trong xã hội', 'Hướng dẫn']) {
      expect(find.text(text), findsNothing);
    }
    expect(tester.takeException(), isNull);
  });
}
