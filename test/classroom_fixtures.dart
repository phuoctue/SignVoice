import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sign_voice/features/classrooms/classroom_service.dart';
import 'package:sign_voice/services/api/api_client.dart';

import 'auth_fixtures.dart';

const classId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const invitationId = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const classVersion = '2026-12-11';
Map<String, dynamic> classPreviewJson({String mode = 'APPROVE'}) => {
  'className': 'Lớp ký hiệu',
  'teacherName': 'Cô An',
  'teacherVerified': true,
  'joinMode': mode,
  'consent': {'version': classVersion},
};
Map<String, dynamic> myClassJson({
  String state = 'PENDING',
  bool current = true,
}) => {
  'classId': classId,
  'name': 'Lớp ký hiệu',
  'teacherName': 'Cô An',
  'teacherVerified': true,
  'state': state,
  'role': 'STUDENT',
  'classAlias': 'Tên trong lớp',
  'consentVersion': classVersion,
  'consentCurrent': current,
  'archived': false,
  'suspended': false,
};

class ClassroomFixture {
  ClassroomFixture() {
    api = ApiClient(
      client: MockClient(_request),
      tokenStorage: MemoryTokenStore()
        ..accessToken = 'test-access'
        ..refreshToken = 'test-refresh',
    );
    service = ClassroomService(api: api);
  }
  late final ApiClient api;
  late final ClassroomService service;
  final calls = <http.Request>[];
  List<Map<String, dynamic>> items = [], invitations = [];
  bool failReads = false;
  String? failPath;
  String failureCode = 'CLASS_FULL';
  String mode = 'APPROVE';
  String? nextCursor;
  Future<http.Response> _request(http.Request request) async {
    calls.add(request);
    final path = request.url.path;
    if ((failReads && request.method == 'GET') ||
        (failPath != null && path.endsWith(failPath!))) {
      return http.Response(
        jsonEncode({
          'success': false,
          'error': {'code': failureCode, 'message': 'Fixture failure'},
        }),
        409,
        headers: {'content-type': 'application/json'},
      );
    }
    dynamic data = <String, dynamic>{};
    final body = request.body.isEmpty
        ? <String, dynamic>{}
        : jsonDecode(request.body) as Map<String, dynamic>;
    if (request.method == 'GET') {
      data = {
        'items': items,
        'invitations': invitations,
        'nextCursor': nextCursor,
      };
    } else if (path.endsWith('/classes/join/preview')) {
      data = classPreviewJson(mode: mode);
    } else if (path.endsWith('/classes/join') || path.endsWith('/accept')) {
      items = [
        myClassJson(state: mode == 'OPEN' ? 'ACTIVE' : 'PENDING')
          ..['classAlias'] = body['classAlias'],
      ];
      invitations.clear();
      data = {'state': items.single['state']};
    } else if (path.endsWith('/decline')) {
      invitations.clear();
    } else if (request.method == 'DELETE') {
      items.clear();
    } else if (request.method == 'PATCH') {
      items.single['classAlias'] = body['classAlias'] ?? 'Học viên aaaaaa';
    } else if (path.endsWith('/consent')) {
      items.single['consentCurrent'] = true;
    }
    return http.Response(
      jsonEncode({'success': true, 'data': data}),
      200,
      headers: {'content-type': 'application/json'},
    );
  }

  List<http.Request> get writes => calls
      .where((c) => c.method != 'GET' && !c.url.path.endsWith('/preview'))
      .toList();
}
