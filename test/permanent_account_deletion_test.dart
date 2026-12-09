import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/profile/permanent_account_deletion.dart';
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/core/app_state.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'user_data_integration_test.dart' show UserDataFixture, ok;

import 'package:http/http.dart' as http;

class _DeletionFixture extends UserDataFixture {
  int cancellations = 0;
  Future<http.Response>? delayedProfile;
  @override
  Future<http.Response> handle(http.Request request) async {
    if (request.url.path.endsWith('/users/profile') && delayedProfile != null) {
      return delayedProfile!;
    }
    if (request.url.path.endsWith('/users/me/deletion-request')) {
      if (request.method == 'DELETE') {
        cancellations++;
        return ok({'status': 'CANCELLED'});
      }
      return ok({
        'status': 'PENDING',
        'scheduledPurgeAt': '2026-12-16T12:00:00Z',
        'remainingSeconds': 604800,
      });
    }
    return super.handle(request);
  }
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));
  for (final cancelling in [false, true]) {
    testWidgets(
      'stale bootstrap cannot overwrite a newer ${cancelling ? 'cancellation' : 'deletion request'}',
      (tester) async {
        final fixture = _DeletionFixture();
        final pending = {
          'status': 'PENDING',
          'scheduledPurgeAt': '2026-12-16T12:00:00Z',
          'remainingSeconds': 604800,
        };
        fixture.profile['deletionRequest'] = cancelling ? pending : null;
        final state = AppState(service: fixture.service);
        addTearDown(state.dispose);
        state.bindAccount('a' * 24, asGuest: false);
        await state.synchronize();
        final previous = Completer<http.Response>();
        fixture.delayedProfile = previous.future;
        final sync = state.synchronize();
        await tester.pump();
        state.setDeletionRequest(
          cancelling ? {'status': 'CANCELLED'} : pending,
        );
        previous.complete(ok({...fixture.profile}));
        await sync;
        expect(state.deletionRequest?['status'], cancelling ? null : 'PENDING');
        expect(state.syncing, isFalse);
      },
    );
  }
  testWidgets(
    'pending banner shows on restored profile and cancellation unlocks the view',
    (tester) async {
      final fixture = _DeletionFixture();
      fixture.profile['deletionRequest'] = {
        'status': 'PENDING',
        'scheduledPurgeAt': '2026-12-16T12:00:00Z',
        'remainingSeconds': 604800,
      };
      final state = AppState(service: fixture.service);
      state.bindAccount('a' * 24, asGuest: false);
      await state.synchronize();
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: AnimatedBuilder(
              animation: state,
              builder: (context, _) => DeletionStatusBanner(state: state),
            ),
          ),
        ),
      );
      expect(find.textContaining('còn 7 ngày'), findsOneWidget);
      await tester.tap(find.text('Hủy yêu cầu'));
      await tester.pumpAndSettle();
      expect(fixture.cancellations, 1);
      expect(state.deletionRequest, isNull);
      await tester.pumpWidget(const SizedBox());
      state.dispose();
    },
  );
  testWidgets(
    'permanent deletion requires explicit confirmation and password, permits retry, and explains seven days',
    (tester) async {
      var calls = 0;
      String? proof;
      await tester.pumpWidget(
        MaterialApp(
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () => showDialog<void>(
                  context: context,
                  builder: (_) => PermanentDeletionDialog(
                    local: true,
                    submit: (password) async {
                      calls++;
                      proof = password;
                      if (calls == 1) {
                        throw ApiException(
                          message: 'Mật khẩu hiện tại không đúng.',
                          code: 'REAUTH_REQUIRED',
                        );
                      }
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
      expect(find.textContaining('Sau 7 ngày'), findsOneWidget);
      expect(
        tester.widget<FilledButton>(find.byType(FilledButton)).onPressed,
        isNull,
      );
      await tester.enterText(find.byType(TextField).last, 'XÓA');
      await tester.pump();
      await tester.tap(find.text('Yêu cầu xóa sau 7 ngày'));
      await tester.pump();
      expect(calls, 0);
      await tester.enterText(find.byType(TextField).first, 'wrong');
      await tester.tap(find.text('Yêu cầu xóa sau 7 ngày'));
      await tester.pumpAndSettle();
      expect(calls, 1);
      expect(find.byType(PermanentDeletionDialog), findsOneWidget);
      await tester.enterText(find.byType(TextField).first, 'correct');
      await tester.tap(find.text('Yêu cầu xóa sau 7 ngày'));
      await tester.pumpAndSettle();
      expect(calls, 2);
      expect(proof, 'correct');
      expect(find.byType(PermanentDeletionDialog), findsNothing);
    },
  );
  testWidgets(
    'OAuth deletion explains fresh login and cancelling the dialog sends nothing at text scale 200%',
    (tester) async {
      var calls = 0;
      await tester.pumpWidget(
        MaterialApp(
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context)
                .copyWith(textScaler: TextScaler.linear(2)),
            child: child!,
          ),
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () => showDialog<void>(
                  context: context,
                  builder: (_) => PermanentDeletionDialog(
                    local: false,
                    submit: (_) async {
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
      await tester.ensureVisible(find.textContaining('10 phút'));
      expect(find.textContaining('10 phút'), findsOneWidget);
      expect(find.byType(TextField), findsOneWidget);
      await tester.tap(find.text('Hủy'));
      await tester.pumpAndSettle();
      expect(calls, 0);
      expect(tester.takeException(), isNull);
    },
  );
}
