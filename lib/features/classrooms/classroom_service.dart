import '../../services/api/api_client.dart';
import '../../services/api/api_exception.dart';

bool validClassAlias(String value) {
  final alias = value.trim();
  return alias.isNotEmpty &&
      alias.length <= 40 &&
      !RegExp(
        r'@|http|[\x00-\x1f\x7f-\x9f]',
        caseSensitive: false,
      ).hasMatch(alias);
}

String? classCodeFromInput(String input) {
  var code = input.trim();
  if (code.contains('/') || code.contains('?')) {
    try {
      final uri = Uri.parse(code);
      if (uri.hasFragment ||
          !{'/app/lop-cua-toi', '/en/app/lop-cua-toi'}.contains(uri.path) ||
          (uri.hasScheme && !{'https', 'http'}.contains(uri.scheme))) {
        return null;
      }
      final codes = uri.queryParametersAll['code'];
      if (codes == null || codes.length != 1) return null;
      code = codes.single;
    } on FormatException {
      return null;
    }
  }
  final normalized = code.replaceAll(RegExp(r'[\s-]'), '').toUpperCase();
  return code.length <= 24 &&
          RegExp(r'^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$').hasMatch(normalized)
      ? code
      : null;
}

Map<String, dynamic> _record(dynamic value) {
  if (value is! Map<String, dynamic>) throw const FormatException('classroom');
  return value;
}

String _text(Map<String, dynamic> row, String key) {
  final value = row[key];
  if (value is! String) throw const FormatException('classroom');
  return value;
}

String _id(Map<String, dynamic> row, String key) {
  final value = _text(row, key);
  if (!RegExp(r'^[a-f\d]{24}$', caseSensitive: false).hasMatch(value)) {
    throw const FormatException('classroom');
  }
  return value;
}

class ClassPreview {
  const ClassPreview({
    required this.name,
    required this.teacher,
    required this.verified,
    required this.version,
    this.joinMode,
    this.code,
    this.invitationId,
    this.classId,
  });
  final String name, teacher, version;
  final bool verified;
  final String? joinMode, code, invitationId, classId;

  factory ClassPreview.decode(
    dynamic value, {
    String? code,
    bool invitation = false,
  }) {
    final row = _record(value);
    if (!{'OPEN', 'APPROVE'}.contains(row['joinMode'])) {
      throw const FormatException('classroom');
    }
    return ClassPreview(
      name: _text(row, 'className'),
      teacher: _text(row, 'teacherName'),
      verified: row['teacherVerified'] == true,
      version: _text(_record(row['consent']), 'version'),
      joinMode: row['joinMode'],
      code: code,
      invitationId: invitation || row.containsKey('id') ? _id(row, 'id') : null,
    );
  }
}

class MyClass {
  MyClass.decode(dynamic value) {
    final row = _record(value);
    id = _id(row, 'classId');
    name = _text(row, 'name');
    teacher = _text(row, 'teacherName');
    version = _text(row, 'consentVersion');
    state = _text(row, 'state');
    role = _text(row, 'role');
    if (!{'ACTIVE', 'PENDING'}.contains(state) ||
        !{'STUDENT', 'TEACHER'}.contains(role)) {
      throw const FormatException('classroom');
    }
    alias = row['classAlias'] is String ? row['classAlias'] : '';
    archived = row['archived'] == true;
    suspended = row['suspended'] == true;
    current = row['consentCurrent'] == true;
    verified = row['teacherVerified'] == true;
  }
  late final String id, name, teacher, version, state, role, alias;
  late final bool archived, suspended, current, verified;
  ClassPreview get renewal => ClassPreview(
    name: name,
    teacher: teacher,
    verified: verified,
    version: version,
    classId: id,
  );
}

class MyClassesPage {
  MyClassesPage.decode(dynamic value) {
    final row = _record(value);
    if (row['items'] is! List || row['invitations'] is! List) {
      throw const FormatException('classroom');
    }
    items = (row['items'] as List).map(MyClass.decode).toList();
    invitations = (row['invitations'] as List)
        .map((v) => ClassPreview.decode(v, invitation: true))
        .toList();
    nextCursor = row['nextCursor'] == null ? null : _id(row, 'nextCursor');
  }
  late final List<MyClass> items;
  late final List<ClassPreview> invitations;
  late final String? nextCursor;
}

class ClassroomService {
  ClassroomService({ApiClient? api}) : api = api ?? ApiClient.instance;
  final ApiClient api;
  Future<MyClassesPage> list({String? cursor}) async => MyClassesPage.decode(
    _record(
      await api.get('/me/classes', queryParameters: {'cursor': ?cursor}),
    )['data'],
  );
  Future<ClassPreview> preview(String code) async => ClassPreview.decode(
    _record(
      await api.post('/classes/join/preview', body: {'code': code}),
    )['data'],
    code: code,
  );
  Future<void> accept(ClassPreview target, String alias, bool eligible) async {
    if (!eligible || (target.classId == null && !validClassAlias(alias))) {
      throw ApiException(
        message: 'Invalid consent',
        code: 'VALIDATION_ERROR',
        statusCode: 422,
      );
    }
    final path = target.classId != null
        ? '/classes/${target.classId}/consent'
        : target.invitationId != null
        ? '/class-invitations/${target.invitationId}/accept'
        : '/classes/join';
    await api.post(
      path,
      body: {
        'consentVersion': target.version,
        'eligibilityConfirmed': eligible,
        if (target.classId == null) 'classAlias': alias.trim(),
        if (target.classId == null && target.invitationId == null)
          'code': target.code,
      },
    );
  }

  Future<void> decline(String id) async {
    await api.post('/class-invitations/$id/decline', body: <String, dynamic>{});
  }

  Future<void> alias(String id, String? alias) async {
    if (alias != null && !validClassAlias(alias)) {
      throw ApiException(
        message: 'Invalid alias',
        code: 'VALIDATION_ERROR',
        statusCode: 422,
      );
    }
    await api.patch(
      '/classes/$id/membership',
      body: {'classAlias': alias?.trim()},
    );
  }

  Future<void> leave(String id) async {
    await api.delete('/classes/$id/membership', body: <String, dynamic>{});
  }
}
