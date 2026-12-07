import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/rewards/rewards_screen.dart';

void main() {
  testWidgets('achievements precede roadmap and hide legacy goals', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SingleChildScrollView(
            child: RewardsView(
              data: const {
                'enabled': true,
                'streakDays': 3,
                'catalog': [
                  {
                    'name': 'Mốc tiếp',
                    'criteria': {'threshold': 7},
                  },
                ],
                'grants': [
                  {'_id': 'old', 'name': 'Không hiển thị', 'kind': 'GOAL'},
                  {
                    '_id': 'b',
                    'name': 'Chăm học',
                    'kind': 'BADGE',
                    'seenAt': 'seen',
                  },
                ],
              },
              codes: const {},
              busy: false,
              onReveal: (_) {},
              onCopy: (_) {},
              onSeen: () {},
            ),
          ),
        ),
      ),
    );
    expect(find.text('Thành tựu của bạn'), findsOneWidget);
    expect(find.text('Không hiển thị'), findsNothing);
    expect(
      tester.getTopLeft(find.text('Thành tựu của bạn')).dy,
      lessThan(tester.getTopLeft(find.text('Hành trình một năm')).dy),
    );
    expect(find.text('Huy hiệu'), findsOneWidget);
  });
}
