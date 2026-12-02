import 'package:flutter_test/flutter_test.dart';
import 'package:timezone/data/latest.dart' as data;
import 'package:timezone/timezone.dart' as tz;
import 'package:sign_voice/services/notifications/study_reminder.dart';

void main() {
  data.initializeTimeZones();
  final location = tz.getLocation('Asia/Ho_Chi_Minh');
  test('V68B skips only today after goal completion and keeps next week', () {
    final now = tz.TZDateTime(location, 2026, 12, 2, 10);
    const reminder = StudyReminder(enabled: true);
    expect(reminder.nextForDay(3, now, completedDate: '2026-12-02').day, 9);
    expect(reminder.nextForDay(4, now, completedDate: '2026-12-02').day, 3);
    expect(reminder.nextForDay(3, now, completedDate: '2026-12-01').day, 2);
  });
  test('V68B quiet hours exclude night schedules', () {
    expect(const StudyReminder(hour: 22).inQuietHours, isTrue);
    expect(const StudyReminder(hour: 7).inQuietHours, isTrue);
    expect(const StudyReminder(hour: 8).inQuietHours, isFalse);
    expect(const StudyReminder(hour: 21, minute: 59).inQuietHours, isFalse);
  });
}
