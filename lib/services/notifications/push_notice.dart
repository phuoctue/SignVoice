class PushNotice {
  const PushNotice(
    this.notificationId,
    this.title,
    this.body,
    this.route, {
    this.unreadCount = 1,
    this.silent = false,
  });
  final String notificationId, title, body, route;
  final int unreadCount;
  final bool silent;
  // One notification represents the inbox so launchers do not sum its count repeatedly.
  static const systemId = 7200;
  static const systemTag = 'signvoice_inbox';
  static const channelId = 'signvoice_updates_v2';
  int get id => systemId;
}

PushNotice? pushNoticeFor(
  Map<String, dynamic> data,
  String? owner, {
  DateTime? now,
}) {
  if (owner == null || data['userId'] != owner) return null;
  final expires = int.tryParse('${data['expiresAt']}');
  final unread = data.containsKey('unreadCount')
      ? int.tryParse('${data['unreadCount']}')
      : 1;
  final id = data['notificationId'],
      title = data['title'],
      body = data['body'],
      route = data['route'] == '/badge-sync' && data['silent'] == 'true'
          ? '/notifications'
          : data['route'];
  if ((data.containsKey('silent') &&
          data['silent'] != 'true' &&
          data['silent'] != 'false') ||
      unread == null ||
      unread < 0 ||
      unread > 0x7fffffff ||
      expires == null ||
      expires <= (now ?? DateTime.now()).millisecondsSinceEpoch ||
      id is! String ||
      !RegExp(r'^[a-f0-9]{24}$').hasMatch(id) ||
      title is! String ||
      title.isEmpty ||
      title.length > 160 ||
      body is! String ||
      body.length > 1024 ||
      !const {
        '/notifications',
        '/learn',
        '/learn?tab=1',
        '/rewards',
      }.contains(route)) {
    return null;
  }
  return PushNotice(
    id,
    title,
    body,
    route as String,
    unreadCount: unread,
    silent: data['silent'] == 'true',
  );
}
