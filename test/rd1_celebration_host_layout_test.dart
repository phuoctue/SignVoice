import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:sign_voice/features/rewards/reward_celebration.dart';

void main() {
  testWidgets(
    'celebration host wraps a home Scaffold without changing constraints',
    (tester) async {
      final state = AppState();
      addTearDown(state.dispose);
      await tester.pumpWidget(
        AppScope(
          state: state,
          child: const MaterialApp(
            home: RewardCelebrationHost(child: Scaffold(body: Text('Home'))),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Home'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );
}
