/// Accept only destinations implemented by SignVoice, never a payload URL.
String notificationDestination(Map<String, dynamic> item) {
  final kind = item['kind'];
  if (kind != null &&
      !const {
        'NEW_WORDS',
        'REVIEW',
        'TEST',
        'STUDY_REMINDER',
        'REWARD',
        'TEACHER',
        'CLASS_INVITATION',
        'CLASS_JOIN_APPROVED',
        'CLASS_MEMBER_REMOVED',
        'ASSIGNMENT_NEW',
      }.contains(kind)) {
    return '/notifications';
  }
  final route = item['route'];
  if (route is String && isNotificationDestination(route)) return route;
  return switch (kind) {
    'REWARD' => '/rewards',
    'REVIEW' || 'STUDY_REMINDER' || 'TEST' => '/learn?tab=1',
    'NEW_WORDS' => '/learn',
    _ => '/notifications',
  };
}

bool isNotificationDestination(String route) =>
    const {
      '/notifications',
      '/learn',
      '/learn?tab=1',
      '/rewards',
      '/app/giao-vien',
      '/app/ho-so/giao-vien',
      '/app/lop-cua-toi',
      '/app/tu-dien/bo-suu-tap',
    }.contains(route) ||
    RegExp(r'^/app/tu-dien/bo-suu-tap/(?:[a-f0-9]{24}|chia-se/[a-f0-9]{32})$')
        .hasMatch(route) ||
    RegExp(r'^/assignments/[a-f0-9]{24}$').hasMatch(route);
