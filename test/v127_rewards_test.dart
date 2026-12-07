import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/rewards/rewards_screen.dart';

void main() {
  testWidgets(
    'shows milestone progress, earned badge and voucher action with reduced motion',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      var revealed = '';
      await tester.pumpWidget(
        MaterialApp(
          home: MediaQuery(
            data: const MediaQueryData(
              disableAnimations: true,
              textScaler: TextScaler.linear(1.5),
            ),
            child: Scaffold(
              body: SingleChildScrollView(
                child: RewardsView(
                  data: {
                    'enabled': true,
                    'streakDays': 11,
                    'next': {'name': 'Hai tuần rực sáng', 'threshold': 14},
                    'grants': [
                      {
                        '_id': 'badge',
                        'name': 'Tuần 1',
                        'kind': 'BADGE',
                        'status': 'GRANTED',
                        'seenAt': 'seen',
                      },
                      {
                        '_id': 'voucher',
                        'name': 'Mã ưu đãi',
                        'kind': 'VOUCHER_CODE',
                        'status': 'GRANTED',
                        'seenAt': null,
                      },
                    ],
                  },
                  codes: const {},
                  busy: false,
                  onReveal: (id) => revealed = id,
                  onCopy: (_) {},
                  onSeen: () {},
                ),
              ),
            ),
          ),
        ),
      );
      expect(find.text('Còn 3 ngày để nhận Hai tuần rực sáng'), findsOneWidget);
      expect(
        tester
            .widget<CircularProgressIndicator>(
              find.byType(CircularProgressIndicator),
            )
            .value,
        11 / 14,
      );
      expect(find.text('Tuần 1'), findsOneWidget);
      expect(find.text('Bạn đã nhận 1 phần thưởng!'), findsOneWidget);
      await tester.ensureVisible(find.text('Xem mã ưu đãi'));
      await tester.tap(find.text('Xem mã ưu đãi'));
      expect(revealed, 'voucher');
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets('flag off hides rewards and voucher codes', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: RewardsView(
            data: const {'enabled': false},
            codes: const {'voucher': 'SECRET'},
            busy: false,
            onReveal: (_) {},
            onCopy: (_) {},
            onSeen: () {},
          ),
        ),
      ),
    );
    expect(find.text('Phần thưởng đang tạm tắt.'), findsOneWidget);
    expect(find.text('SECRET'), findsNothing);
  });
}
