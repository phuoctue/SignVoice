import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/learning_notebook_models.dart';

Map<String, dynamic> sentenceMistakesFixture() => {
  'windowDays': 7,
  'counts': {'total': 1, 'resolved': 0, 'unresolved': 1, 'unavailable': 1},
  'pagination': {'page': 1, 'pageSize': 20, 'total': 2, 'totalPages': 1},
  'items': [
    for (final available in [true, false])
      {
        'unitId': 'aaaaaaaaaaaaaaaaaaaaaaaa',
        'topicId': 'bbbbbbbbbbbbbbbbbbbbbbbb',
        'title': 'Bài tập câu',
        'contentVersion': available ? 2 : 1,
        'available': available,
        'unavailableReason': available ? null : 'VERSION_CHANGED',
        'resolved': false,
        'attempts': 2,
        'misses': 1,
        'lastWrongAt': '2026-12-09T00:00:00.000Z',
        'lastReviewedAt': '2026-12-10T00:00:00.000Z',
      },
  ],
};
void main() {
  test(
    'sentence mistakes validate seven-day counts and version availability',
    () {
      final page = SentenceMistakesPage.decode(sentenceMistakesFixture());
      expect(page.items.length, 2);
      expect(page.unresolved, 1);
      expect(page.unavailable, 1);
      expect(
        () => SentenceMistakesPage.decode({
          ...sentenceMistakesFixture(),
          'windowDays': 90,
        }),
        throwsFormatException,
      );
      final invalid = sentenceMistakesFixture();
      (invalid['items'] as List).first['available'] = false;
      expect(() => SentenceMistakesPage.decode(invalid), throwsFormatException);
    },
  );
}
