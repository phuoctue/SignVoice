import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sign_voice/l10n/app_localizations_en.dart';
import 'package:sign_voice/l10n/app_localizations_vi.dart';
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/services/sign_ai/sign_ai_access.dart';

void main() {
  test('disabled TEST health becomes AI_UNAVAILABLE', () async {
    final client = MockClient((request) async {
      expect(request.url.toString(), 'https://example.test/sign-ai/health');
      return http.Response(
        '{"success":false,"error":{"code":"AI_UNAVAILABLE"}}',
        503,
      );
    });
    await expectLater(
      ensureAiAvailable('https://example.test/sign-ai', client: client),
      throwsA(
        isA<ApiException>().having((e) => e.code, 'code', 'AI_UNAVAILABLE'),
      ),
    );
  });

  test('healthy service permits streaming', () async {
    await ensureAiAvailable(
      'https://example.test/sign-ai/',
      client: MockClient((_) async => http.Response('{"status":"ok"}', 200)),
    );
  });

  test(
    'transport and timeout failures never claim the phone is offline',
    () async {
      for (final error in [
        http.ClientException('Failed host lookup'),
        TimeoutException('slow'),
      ]) {
        try {
          await ensureAiAvailable(
            'https://example.test/sign-ai',
            client: MockClient((_) async => throw error),
          );
          fail('Expected a service failure');
        } on ApiException catch (failure) {
          final vi = signAiError(failure, AppLocalizationsVi());
          final en = signAiError(failure, AppLocalizationsEn());
          expect(vi, isNot(contains('Không có kết nối mạng')));
          expect(en, isNot(vi));
          expect(vi, contains(error is TimeoutException ? 'chậm' : 'kết nối'));
        }
      }
    },
  );

  test('WebSocket socket failures describe a service connection problem', () {
    expect(
      signAiError(
        'WebSocketChannelException: SocketException: Connection refused',
        AppLocalizationsVi(),
      ),
      isNot(contains('Không có kết nối mạng')),
    );
  });
}
