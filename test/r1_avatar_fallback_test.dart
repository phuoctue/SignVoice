import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/widgets/user_avatar.dart';

void main() {
  testWidgets(
    'reward avatars remain local and safe for absent or invalid keys',
    (tester) async {
      for (final key in ['', 'missing.svg', 'avatar-99']) {
        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(body: RewardAvatarPicture(avatarKey: key)),
          ),
        );
        expect(find.byType(Icon), findsOneWidget);
        expect(find.byType(Image), findsNothing);
        expect(
          tester.getSize(find.byType(RewardAvatarPicture)),
          const Size(56, 56),
        );
        expect(tester.takeException(), isNull);
      }
    },
  );
  testWidgets('unavailable personal image retains coloured initials fallback', (
    tester,
  ) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(
          body: UserAvatar(
            name: 'Minh Anh',
            url: 'https://invalid.example/missing.png',
            color: Colors.blue,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('M'), findsOneWidget);
    expect(
      tester.widget<CircleAvatar>(find.byType(CircleAvatar)).backgroundColor,
      Colors.blue,
    );
    expect(tester.takeException(), isNull);
  });
}
