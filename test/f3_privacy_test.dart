import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/profile/account_data_reset_dialog.dart';
import 'package:sign_voice/features/profile/session_format.dart';

void main() {
  test('session IP is masked and malformed values are hidden', () {
    expect(maskSessionIp('203.0.113.45'), '203.0.113.xxx');
    expect(maskSessionIp('::ffff:203.0.113.45'), '203.0.113.xxx');
    expect(maskSessionIp('203.0.113.45, 10.0.0.1'), '203.0.113.xxx');
    expect(maskSessionIp('2001:db8::abcd'), '2001:db8:…');
    expect(maskSessionIp('invalid'), '');
  });
  testWidgets('reset requires explicit word; cancel does not invoke deletion', (
    tester,
  ) async {
    var calls = 0;
    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) => Scaffold(
            body: TextButton(
              onPressed: () => showDialog<bool>(
                context: context,
                builder: (_) => AccountDataResetDialog(
                  submit: () async {
                    calls++;
                  },
                ),
              ),
              child: const Text('Open'),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Open'));
    await tester.pumpAndSettle();
    expect(
      tester.widget<FilledButton>(find.byType(FilledButton)).onPressed,
      isNull,
    );
    await tester.enterText(find.byType(TextField), 'XÓA');
    await tester.pump();
    expect(
      tester.widget<FilledButton>(find.byType(FilledButton)).onPressed,
      isNotNull,
    );
    await tester.tap(find.text('Hủy'));
    await tester.pumpAndSettle();
    expect(calls, 0);
    await tester.tap(find.text('Open'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'XÓA');
    await tester.pump();
    await tester.tap(find.text('Xóa dữ liệu'));
    await tester.pumpAndSettle();
    expect(calls, 1);
  });
}
