import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/rewards/rewards_screen.dart';

void main() {
  testWidgets('year roadmap shows next milestone and equips an earned frame', (
    tester,
  ) async {
    String? equipped;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SingleChildScrollView(
            child: RewardsView(
              data: {
                'enabled': true,
                'streakDays': 300,
                'next': {'name': 'Khung huyền thoại', 'threshold': 365},
                'catalog': [
                  {
                    'name': 'Khung huyền thoại',
                    '_id': 'year',
                    'icon': '🦋',
                    'criteria': {'threshold': 365},
                  },
                ],
                'grants': [
                  {
                    '_id': 'earned',
                    'definitionId': 'rainbow',
                    'name': 'Khung cầu vồng',
                    'kind': 'AVATAR_FRAME',
                    'status': 'GRANTED',
                    'seenAt': 'seen',
                  },
                ],
              },
              codes: const {},
              busy: false,
              onReveal: (_) {},
              onCopy: (_) {},
              onSeen: () {},
              onEquip: (id, value) {
                if (value) equipped = id;
              },
            ),
          ),
        ),
      ),
    );
    expect(find.text('1 năm · 365 ngày'), findsOneWidget);
    expect(find.text('Còn 65 ngày'), findsOneWidget);
    await tester.ensureVisible(find.text('Trang bị'));
    await tester.tap(find.text('Trang bị'));
    expect(equipped, 'earned');
    expect(tester.takeException(), isNull);
  });
}
