import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/services/learning/learning_service.dart';

import 'auth_fixtures.dart';

void main() {
  late ApiClient api;
  late LearningService service;
  late List<http.Request> requests;
  setUp(() {
    requests = [];
    api = ApiClient(
      tokenStorage: MemoryTokenStore(),
      client: MockClient((r) async {
        requests.add(r);
        return http.Response(
          jsonEncode({
            'success': true,
            'data': {'items': [], 'pages': 1},
          }),
          200,
        );
      }),
    );
    service = LearningService(client: api);
  });
  tearDown(() => api.dispose());

  test('empty permissions do not PATCH, explicit false is preserved, other field is omitted', () async {
    await service.updateCollectionPermissions('collection');
    expect(requests, isEmpty);
    await service.updateCollectionPermissions(
      'collection',
      allowSaveForLearning: false,
    );
    expect(requests.single.method, 'PATCH');
    expect(
      requests.single.url.path,
      '/api/v1/collection-teaching/collection/permissions',
    );
    expect(jsonDecode(requests.single.body), {'allowSaveForLearning': false});
    await service.updateCollectionPermissions(
      'collection',
      allowTeaching: true,
    );
    expect(jsonDecode(requests.last.body), {'allowTeaching': true});
  });

  test(
    'approve and decline send the displayed version and exact backend actions',
    () async {
      await service.reviewCollectionPermission('grant', 3, approve: true);
      await service.reviewCollectionPermission('grant', 4, approve: false);
      expect(requests.map((r) => r.method), ['POST', 'POST']);
      expect(requests.map((r) => r.url.path), [
        '/api/v1/collection-teaching/requests/grant/approve',
        '/api/v1/collection-teaching/requests/grant/reject',
      ]);
      expect(requests.map((r) => jsonDecode(r.body)), [
        {'version': 3},
        {'version': 4},
      ]);
    },
  );

  test('learning status and request list use strict query contracts without search', () async {
    await service.collectionPermissionStatus('code');
    await service.collectionPermissionRequests('id', page: 2);
    await service.requestCollectionPermission('code', '  Xin học  ');
    expect(requests[0].url.queryParameters, {'kind': 'LEARN'});
    expect(requests[1].url.queryParameters, {'page': '2'});
    expect(requests[1].url.path, '/api/v1/collection-teaching/id/requests');
    expect(jsonDecode(requests[2].body), {
      'kind': 'LEARN',
      'message': 'Xin học',
    });
    expect(
      requests[2].url.path,
      '/api/v1/collection-teaching/shared/code/request',
    );
  });

  test('sharing and unpublishing never send permissions; import reuses the existing API', () async {
    await service.shareCollection('id', true);
    await service.shareCollection('id', false);
    await service.publishCollection('id', false);
    await service.importCollection('code');
    expect(requests.map((r) => jsonDecode(r.body)), [
      {'enabled': true},
      {'enabled': false},
      {'enabled': false},
      {'code': 'code'},
    ]);
  });

  test('a stale review version surfaces the API conflict', () async {
    final conflict = ApiClient(
      tokenStorage: MemoryTokenStore(),
      client: MockClient(
        (r) async => http.Response(
          jsonEncode({
            'success': false,
            'error': {
              'code': 'COLLECTION_TEACHING_CONFLICT',
              'message': 'Changed',
            },
          }),
          409,
        ),
      ),
    );
    addTearDown(conflict.dispose);
    await expectLater(
      LearningService(client: conflict)
          .reviewCollectionPermission('grant', 1, approve: true),
      throwsA(isA<ApiException>().having((e) => e.statusCode, 'status', 409)),
    );
  });
}
