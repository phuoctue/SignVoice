import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sign_voice/services/api/api_client.dart';
import 'package:sign_voice/services/api/api_exception.dart';
import 'package:sign_voice/services/learning/learning_service.dart';
import 'package:sign_voice/features/learning/camera_practice/camera_api_model.dart';

import '../auth_fixtures.dart';

void main() {
  test('topic decodes camera status, explicit unlock and template reference safely', () {
    final page = LearningPage.fromJson({
      'items': [
        {
          'cameraStatus': 'PASSED',
          'unlocked': true,
          'signTemplate': {
            'status': 'READY',
            'url': '/sign-media/tpl/${'a' * 64}.json',
            'version': '1',
          },
        },
        {
          'cameraStatus': 'unknown',
          'unlocked': 'true',
          'signTemplate': {
            'status': 'READY',
            'url': 'https://other.example/template.json',
            'version': '1',
          },
        },
      ],
    });
    expect(page.items.first['cameraStatus'], 'PASSED');
    expect(page.items.first['unlocked'], true);
    expect(SignTemplateRef.decode(page.items.first['signTemplate']), isNotNull);
    expect(page.items.last['cameraStatus'], 'NONE');
    expect(page.items.last['unlocked'], false);
    expect(page.items.last['signTemplate'], isNull);
  });

  test(
    'camera service decodes server verdict and sends metrics only',
    () async {
      final bodies = <Map>[];
      final client = ApiClient(
        tokenStorage: MemoryTokenStore(),
        client: MockClient((r) async {
          if (r.url.path.endsWith('camera-policy')) {
            return http.Response(
              jsonEncode({
                'data': {
                  'enabled': true,
                  'requiredForProgress': true,
                  'thresholds': {'score': .82, 'quality': .8},
                  'scorerVersion': 'landmark-dtw-v1',
                  'bypassReasons': ['ACCESSIBILITY'],
                  'allowedTemplateStatuses': ['READY'],
                },
              }),
              200,
            );
          }
          bodies.add(jsonDecode(r.body) as Map);
          return http.Response(
            '{"data":{"passed":false,"bypass":false,"bestScore":0.9,"unlocked":false}}',
            200,
          );
        }),
      );
      addTearDown(client.dispose);
      final service = LearningService(client: client),
          policy = await LearningService(client: client).getCameraPolicy();
      expect(policy.requiredForProgress, isTrue);
      final result = await service.postCameraAttempt('topic', {
        'attemptId': 'attempt_123',
        'entryId': 'entry',
        'score': .9,
        'quality': .9,
        'reasons': <String>[],
        'templateVersion': '1',
        'scorerVersion': policy.scorerVersion,
        'durationMs': 1000,
        'outcome': 'PASS',
      });
      expect(result.passed, isFalse);
      expect(result.unlocked, isFalse);
      expect(bodies.single.keys.toSet(), {
        'attemptId',
        'entryId',
        'score',
        'quality',
        'reasons',
        'templateVersion',
        'scorerVersion',
        'durationMs',
        'outcome',
      });
    },
  );
  test(
    'policy and verdict reject malformed contracts instead of opening gate',
    () {
      expect(() => CameraPolicy.fromJson({}), throwsFormatException);
      expect(
        () => CameraAttemptVerdict.fromJson({
          'passed': true,
          'bypass': false,
          'unlocked': 'true',
          'bestScore': null,
        }),
        throwsFormatException,
      );
    },
  );
  test('camera write preserves 429 and conflict for screen recovery', () async {
    final client = ApiClient(
      tokenStorage: MemoryTokenStore(),
      client: MockClient(
        (r) async => http.Response(
          '{"success":false,"error":{"code":"CAMERA_ATTEMPT_CONFLICT","message":"Conflict"}}',
          409,
        ),
      ),
    );
    addTearDown(client.dispose);
    await expectLater(
      LearningService(client: client).postCameraAttempt('topic', {}),
      throwsA(
        isA<ApiException>().having(
          (e) => e.code,
          'code',
          'CAMERA_ATTEMPT_CONFLICT',
        ),
      ),
    );
  });
}
