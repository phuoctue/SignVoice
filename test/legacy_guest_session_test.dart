import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sign_voice/providers/auth_provider.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/auth/auth_service.dart';

import 'auth_fixtures.dart';

void main() {
  test(
    'stored legacy guest returns to login without retired API calls',
    () async {
      final store = MemoryTokenStore()
        ..accessToken = 'legacy-access'
        ..refreshToken = 'legacy-refresh';
      final paths = <String>[];
      final api = ApiClient(
        tokenStorage: store,
        client: MockClient((request) async {
          paths.add(request.url.path);
          expect(request.url.path, '/api/v1/auth/me');
          return http.Response(
            jsonEncode({
              'success': true,
              'data': testUser(guest: true).toJson(),
            }),
            200,
          );
        }),
      );
      final auth = AuthProvider(
        authService: AuthService(apiClient: api, tokenStorage: store),
      );
      addTearDown(auth.dispose);
      addTearDown(api.dispose);
      await auth.initialize();
      expect(auth.state, AuthState.unauthenticated);
      expect(auth.user, isNull);
      expect(auth.errorMessage, isNull);
      expect(store.accessToken, isNull);
      expect(store.refreshToken, isNull);
      expect(paths, ['/api/v1/auth/me']);
    },
  );
}
