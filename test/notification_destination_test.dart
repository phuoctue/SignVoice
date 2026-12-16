import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/services/notifications/notification_destination.dart';
import 'package:sign_voice/services/notifications/notification_navigation.dart';

void main() {
  test('known routes and kinds select existing destinations, unknown types use inbox', () {
    final collection = '/app/tu-dien/bo-suu-tap/${'a' * 24}';
    final assignment = '/assignments/${'b' * 24}';
    for (final route in [
      collection,
      assignment,
      '/app/giao-vien',
      '/app/ho-so/giao-vien',
      '/app/lop-cua-toi',
      '/rewards',
      '/learn?tab=1',
    ]) {
      expect(notificationDestination({'route': route}), route);
    }
    expect(
      notificationDestination({'kind': 'ASSIGNMENT_NEW', 'route': assignment}),
      assignment,
    );
    expect(notificationDestination({'kind': 'REWARD'}), '/rewards');
    expect(notificationDestination({'kind': 'STUDY_REMINDER'}), '/learn?tab=1');
    expect(notificationDestination({'kind': 'NEW_WORDS'}), '/learn');
    expect(notificationDestination({'kind': 'UNKNOWN'}), '/notifications');
    expect(
      notificationDestination({'kind': 'UNKNOWN', 'route': '/rewards'}),
      '/notifications',
    );
  });

  test('website routes use configured origin, preserve locale and reject redirects', () {
    final origin = Uri.parse('https://signvoice-test.onrender.com/api/v1');
    final collection = '/app/tu-dien/bo-suu-tap/${'a' * 24}';
    expect(
      notificationWebsiteUri(collection, origin: origin).toString(),
      'https://signvoice-test.onrender.com$collection#collection-grants-title',
    );
    expect(
      notificationWebsiteUri(
        '/app/giao-vien',
        origin: origin,
        languageCode: 'en',
      ).toString(),
      'https://signvoice-test.onrender.com/en/app/giao-vien',
    );
    for (final route in [
      'https://evil.invalid/app/giao-vien',
      '//evil.invalid/app/giao-vien',
      '/app/giao-vien?next=https://evil.invalid',
      '/app/tu-dien/bo-suu-tap/../giao-vien',
      '/app/tu-dien/bo-suu-tap/${'a' * 24}/',
      '/app/%67iao-vien',
      '/rewards',
    ]) {
      expect(notificationWebsiteUri(route, origin: origin), isNull);
      if (route != '/rewards') {
        expect(notificationDestination({'route': route}), '/notifications');
      }
    }
  });
}
