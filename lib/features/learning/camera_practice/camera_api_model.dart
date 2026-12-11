bool _unit(dynamic v) => v is num && v.isFinite && v >= 0 && v <= 1;
const cameraBypassReasons = [
  'NO_CAMERA',
  'PERMISSION_DENIED',
  'ACCESSIBILITY',
  'NO_TEMPLATE',
  'DEVICE_UNSUPPORTED',
];

class CameraPolicy {
  const CameraPolicy({
    required this.enabled,
    required this.requiredForProgress,
    required this.scoreThreshold,
    required this.qualityThreshold,
    required this.scorerVersion,
    required this.bypassReasons,
    this.allowedTemplateStatuses = const ['READY'],
  });
  factory CameraPolicy.fromJson(Map<String, dynamic> json) {
    final t = json['thresholds'],
        b = json['bypassReasons'],
        statuses = json['allowedTemplateStatuses'] ?? ['READY'];
    if (json['enabled'] is! bool ||
        json['requiredForProgress'] is! bool ||
        t is! Map ||
        !_unit(t['score']) ||
        !_unit(t['quality']) ||
        json['scorerVersion'] is! String ||
        !RegExp(r'^[A-Za-z0-9._:-]{1,64}$').hasMatch(json['scorerVersion']) ||
        b is! List ||
        b.any((v) => !cameraBypassReasons.contains(v)) ||
        statuses is! List ||
        statuses.any((v) => !['READY', 'NEEDS_REVIEW'].contains(v))) {
      throw const FormatException('Invalid camera policy');
    }
    return CameraPolicy(
      enabled: json['enabled'],
      requiredForProgress: json['requiredForProgress'],
      scoreThreshold: (t['score'] as num).toDouble(),
      qualityThreshold: (t['quality'] as num).toDouble(),
      scorerVersion: json['scorerVersion'],
      bypassReasons: b.cast<String>(),
      allowedTemplateStatuses: statuses.cast<String>(),
    );
  }
  final bool enabled, requiredForProgress;
  final double scoreThreshold, qualityThreshold;
  final String scorerVersion;
  final List<String> bypassReasons, allowedTemplateStatuses;
}

class SignTemplateRef {
  const SignTemplateRef({
    required this.status,
    required this.url,
    required this.version,
    this.hash,
  });
  static SignTemplateRef? decode(dynamic value) {
    if (value is! Map ||
        value['status'] is! String ||
        value['version'] is! String ||
        value['url'] is! String ||
        !RegExp(r'^/sign-media/tpl/[a-f0-9]{64}\.json$')
            .hasMatch(value['url']) ||
        !RegExp(r'^[A-Za-z0-9._:-]{1,64}$').hasMatch(value['version'])) {
      return null;
    }
    return SignTemplateRef(
      status: value['status'],
      url: value['url'],
      version: value['version'],
      hash:
          value['hash'] is String &&
              RegExp(r'^[a-f0-9]{64}$').hasMatch(value['hash'])
          ? value['hash'] as String
          : null,
    );
  }

  final String status, url, version;
  final String? hash;
  bool available(CameraPolicy policy) =>
      policy.allowedTemplateStatuses.contains(status);
}

class CameraAttemptVerdict {
  const CameraAttemptVerdict({
    required this.passed,
    required this.bypass,
    required this.unlocked,
    required this.bestScore,
    this.attemptId,
    this.bypassReason,
  });
  factory CameraAttemptVerdict.fromJson(Map<String, dynamic> value) {
    if (value['passed'] is! bool ||
        value['bypass'] is! bool ||
        value['unlocked'] is! bool ||
        (value['bestScore'] != null && !_unit(value['bestScore']))) {
      throw const FormatException('Invalid camera receipt');
    }
    return CameraAttemptVerdict(
      passed: value['passed'],
      bypass: value['bypass'],
      bypassReason: value['bypassReason'] is String
          ? value['bypassReason'] as String
          : null,
      unlocked: value['unlocked'],
      bestScore: (value['bestScore'] as num?)?.toDouble(),
    );
  }
  final String? attemptId;
  final String? bypassReason;
  final bool passed, bypass, unlocked;
  final double? bestScore;
}

bool requiresCameraPractice(Map<String, dynamic> word, [CameraPolicy? policy]) {
  if (word['cameraExempt'] == true) return false;
  final ref = SignTemplateRef.decode(word['signTemplate']);
  if (ref == null) return false;
  return policy != null ? ref.available(policy) : ref.status == 'READY';
}

bool cameraCleared(Map<String, dynamic> word, [CameraPolicy? policy]) {
  if (word['cameraExempt'] == true) return true;
  if (word['cameraStatus'] == 'PASSED' ||
      word['cameraStatus'] == 'NOT_APPLICABLE') {
    return true;
  }
  if (requiresCameraPractice(word, policy)) return false;
  return word['cameraStatus'] == 'BYPASSED';
}
