import '../../services/api/api_client.dart';
import '../../services/api/api_exception.dart';

const homeworkConsentVersion = '2026-12-16';

const _assignmentProgressStatuses = {
  'NOT_STARTED',
  'IN_PROGRESS',
  'DONE',
  'LATE',
  'DONE_LATE',
};
const _assignmentItemStates = {'TODO', 'NEEDS_REVIEW', 'DONE', 'UNAVAILABLE'};

enum StudentHomeworkFilter { todo, overdue, done }

StudentHomeworkFilter studentAssignmentBucket(String status) => switch (status) {
  'DONE' || 'DONE_LATE' => StudentHomeworkFilter.done,
  'LATE' => StudentHomeworkFilter.overdue,
  _ => StudentHomeworkFilter.todo,
};

List<StudentAssignment> filterStudentAssignments(
  List<StudentAssignment> items,
  StudentHomeworkFilter filter,
) =>
    items
        .where((item) => studentAssignmentBucket(item.my.status) == filter)
        .toList()
      ..sort((a, b) => a.dueAt.compareTo(b.dueAt));

AssignmentSnapshotItem? firstUnfinishedAssignmentItem(
  List<AssignmentSnapshotItem> items,
) {
  for (final item in items) {
    if (item.state == 'TODO' || item.state == 'NEEDS_REVIEW') return item;
  }
  return null;
}

AssignmentSnapshotItem? continueAssignmentItem(
  List<AssignmentSnapshotItem> items,
) =>
    firstUnfinishedAssignmentItem(items) ??
    items.where((item) => item.state != 'UNAVAILABLE').firstOrNull;

String formatHomeworkDueAt(DateTime dueAt) {
  final vn = dueAt.toUtc().add(const Duration(hours: 7));
  String two(int n) => n.toString().padLeft(2, '0');
  return '${two(vn.day)}/${two(vn.month)}/${vn.year} ${two(vn.hour)}:${two(vn.minute)}';
}

String formatHomeworkActiveSeconds(
  int seconds, {
  required String minShort,
  required String secShort,
}) {
  if (seconds <= 0) return '0$secShort';
  final mins = seconds ~/ 60;
  final secs = seconds % 60;
  if (mins == 0) return '$secs$secShort';
  return secs == 0 ? '$mins$minShort' : '$mins$minShort $secs$secShort';
}

DateTime _dateTime(Map<String, dynamic> row, String key) {
  final value = DateTime.tryParse(_text(row, key));
  if (value == null) throw const FormatException('classroom');
  return value;
}

DateTime? _optionalDateTime(Map<String, dynamic> row, String key) {
  final raw = row[key];
  if (raw == null) return null;
  if (raw is! String) throw const FormatException('classroom');
  final parsed = DateTime.tryParse(raw);
  if (parsed == null) throw const FormatException('classroom');
  return parsed;
}

int _nonNegativeInt(Map<String, dynamic> row, String key) {
  final value = row[key];
  if (value is! num || !value.isFinite || value < 0) {
    throw const FormatException('classroom');
  }
  return value.toInt();
}

String? _opaqueCursor(Map<String, dynamic> row, String key) {
  final raw = row[key];
  if (raw == null) return null;
  if (raw is! String) throw const FormatException('classroom');
  final trimmed = raw.trim();
  return trimmed.isEmpty ? null : trimmed;
}

class StudentAssignmentProgress {
  const StudentAssignmentProgress({
    required this.done,
    required this.total,
    required this.percent,
    required this.needsReview,
    required this.status,
    required this.activeSeconds,
    required this.late,
    this.startedAt,
    this.completedAt,
    this.accuracy,
  });

  factory StudentAssignmentProgress.decode(dynamic value) {
    final row = _record(value);
    final status = _text(row, 'status');
    if (!_assignmentProgressStatuses.contains(status)) {
      throw const FormatException('classroom');
    }
    final accuracyRaw = row['accuracy'];
    if (accuracyRaw != null && (accuracyRaw is! num || !accuracyRaw.isFinite)) {
      throw const FormatException('classroom');
    }
    return StudentAssignmentProgress(
      done: _nonNegativeInt(row, 'done'),
      total: _nonNegativeInt(row, 'total'),
      percent: _nonNegativeInt(row, 'percent').clamp(0, 100),
      needsReview: row['needsReview'] == null
          ? 0
          : _nonNegativeInt(row, 'needsReview'),
      status: status,
      startedAt: _optionalDateTime(row, 'startedAt'),
      completedAt: _optionalDateTime(row, 'completedAt'),
      activeSeconds: row['activeSeconds'] == null
          ? 0
          : _nonNegativeInt(row, 'activeSeconds'),
      accuracy: (accuracyRaw as num?)?.toDouble(),
      late: row['late'] == true,
    );
  }

  final int done, total, percent, needsReview, activeSeconds;
  final String status;
  final DateTime? startedAt, completedAt;
  final double? accuracy;
  final bool late;
}

class StudentAssignment {
  const StudentAssignment({
    required this.id,
    required this.kind,
    required this.title,
    required this.openAt,
    required this.dueAt,
    required this.status,
    required this.itemCount,
    required this.cameraRequired,
    required this.my,
    this.classId,
    this.className,
    this.instructions,
    this.teacherName,
  });

  factory StudentAssignment.decode(dynamic value) {
    final row = _record(value);
    final kind = _text(row, 'kind');
    final status = _text(row, 'status');
    if (!const {'TOPIC', 'COLLECTION', 'SENTENCES'}.contains(kind) ||
        !const {'ACTIVE', 'CANCELLED'}.contains(status)) {
      throw const FormatException('classroom');
    }
    final requirements = row['requirements'];
    if (requirements != null && requirements is! Map<String, dynamic>) {
      throw const FormatException('classroom');
    }
    return StudentAssignment(
      id: _id(row, 'id'),
      classId: row['classId'] == null ? null : _id(row, 'classId'),
      className: row['className'] is String ? row['className'] as String : null,
      kind: kind,
      title: _text(row, 'title'),
      instructions: row['instructions'] is String
          ? row['instructions'] as String
          : null,
      openAt: _dateTime(row, 'openAt'),
      dueAt: _dateTime(row, 'dueAt'),
      status: status,
      itemCount: _nonNegativeInt(row, 'itemCount'),
      cameraRequired:
          requirements is Map<String, dynamic> &&
          requirements['cameraRequired'] == true,
      teacherName: row['teacherName'] is String
          ? row['teacherName'] as String
          : null,
      my: StudentAssignmentProgress.decode(row['my']),
    );
  }

  final String id, kind, title, status;
  final String? classId, className, instructions, teacherName;
  final DateTime openAt, dueAt;
  final int itemCount;
  final bool cameraRequired;
  final StudentAssignmentProgress my;
}

class StudentAssignmentsSummary {
  const StudentAssignmentsSummary({
    this.all,
    this.todo,
    this.overdue,
    this.done,
  });

  static StudentAssignmentsSummary? decodeOptional(dynamic value) {
    if (value is! Map<String, dynamic>) return null;
    int? count(String key) {
      final raw = value[key];
      return raw is num && raw.isFinite && raw >= 0 ? raw.toInt() : null;
    }

    final summary = StudentAssignmentsSummary(
      all: count('all'),
      todo: count('todo'),
      overdue: count('overdue'),
      done: count('done'),
    );
    return summary.all == null &&
            summary.todo == null &&
            summary.overdue == null &&
            summary.done == null
        ? null
        : summary;
  }

  final int? all, todo, overdue, done;
}

class StudentAssignmentsPage {
  const StudentAssignmentsPage({
    required this.items,
    this.nextCursor,
    this.summary,
  });

  factory StudentAssignmentsPage.decode(dynamic value) {
    final row = _record(value);
    if (row['items'] is! List) throw const FormatException('classroom');
    return StudentAssignmentsPage(
      items: (row['items'] as List).map(StudentAssignment.decode).toList(),
      nextCursor: _opaqueCursor(row, 'nextCursor'),
      summary: StudentAssignmentsSummary.decodeOptional(row['summary']),
    );
  }

  final List<StudentAssignment> items;
  final String? nextCursor;
  final StudentAssignmentsSummary? summary;
}

class AssignmentSnapshotItem {
  const AssignmentSnapshotItem({
    required this.kind,
    required this.refId,
    required this.title,
    required this.state,
  });

  factory AssignmentSnapshotItem.decode(dynamic value) {
    final row = _record(value);
    final kind = _text(row, 'kind');
    final state = _text(row, 'state');
    if (!const {'WORD', 'SENTENCE'}.contains(kind) ||
        !_assignmentItemStates.contains(state)) {
      throw const FormatException('classroom');
    }
    return AssignmentSnapshotItem(
      kind: kind,
      refId: _id(row, 'refId'),
      title: _text(row, 'title'),
      state: state,
    );
  }

  final String kind, refId, title, state;
}

class StudentAssignmentDetail {
  const StudentAssignmentDetail({
    required this.assignment,
    required this.items,
  });

  factory StudentAssignmentDetail.decode(dynamic value) {
    final row = _record(value);
    if (row['items'] is! List) throw const FormatException('classroom');
    return StudentAssignmentDetail(
      assignment: StudentAssignment.decode(row),
      items: (row['items'] as List).map(AssignmentSnapshotItem.decode).toList(),
    );
  }

  final StudentAssignment assignment;
  final List<AssignmentSnapshotItem> items;
}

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

  Future<StudentAssignmentsPage> myAssignments({
    String? classId,
    String? status,
    int limit = 50,
    String? cursor,
  }) async => StudentAssignmentsPage.decode(
    _record(
      await api.get(
        '/me/assignments',
        queryParameters: {
          'classId': ?classId,
          'status': ?status,
          'limit': '$limit',
          'cursor': ?cursor,
        },
      ),
    )['data'],
  );

  Future<StudentAssignmentDetail> assignmentDetail(
    String classId,
    String assignmentId,
  ) async => StudentAssignmentDetail.decode(
    _record(
      await api.get('/classes/$classId/assignments/$assignmentId'),
    )['data'],
  );

  Future<String?> findAssignmentClassId(String assignmentId) async {
    String? cursor;
    final seenCursors = <String>{};
    for (var page = 0; page < 40; page++) {
      final result = await myAssignments(cursor: cursor);
      for (final item in result.items) {
        if (item.id == assignmentId && item.classId != null) {
          return item.classId;
        }
      }
      final next = result.nextCursor;
      if (next == null || !seenCursors.add(next)) return null;
      cursor = next;
    }
    return null;
  }

  Future<String?> resolveWordTopicId(String entryId) async {
    final data = _record(_record(await api.get('/dictionary/$entryId'))['data']);
    final category = data['categoryId'];
    final raw = category is Map ? category['_id'] ?? category['id'] : category;
    return raw is String && RegExp(r'^[a-f\d]{24}$', caseSensitive: false).hasMatch(raw)
        ? raw
        : null;
  }
}
