import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:sign_voice/widgets/user_avatar.dart';
import 'package:sign_voice/features/rewards/rewards_screen.dart';

void main() {
  testWidgets('renders 24 reward avatar keys without network assets', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Wrap(
            children: [
              for (var i = 1; i <= 24; i++)
                RewardAvatarPicture(
                  avatarKey: 'avatar-${i.toString().padLeft(2, '0')}',
                ),
            ],
          ),
        ),
      ),
    );
    expect(find.byType(RewardAvatarPicture), findsNWidgets(24));
    expect(tester.takeException(), isNull);
  });
  testWidgets('avatar reward shows congratulation and avatar equipment action', (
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
                'streakDays': 1,
                'grants': [
                  {
                    '_id': 'one',
                    'kind': 'AVATAR_PICTURE',
                    'avatarKey': 'avatar-14',
                    'name': 'Bạn mây',
                    'message': 'Minh ơi, bạn đã làm được!',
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
              onEquip: (id, value) => equipped = id,
            ),
          ),
        ),
      ),
    );
    expect(find.text('Minh ơi, bạn đã làm được!'), findsOneWidget);
    await tester.tap(find.text('Trang bị'));
    expect(equipped, 'one');
  });
}
