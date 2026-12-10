import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/learning_notebook_models.dart';

const sentenceMistakeText =
    'Xin chào, bạn khỏe không? Tôi rất vui được gặp bạn hôm nay.';

Map<String, dynamic> sentenceMistakesFixture() => {
  'windowDays': 7,
  'counts': {'total': 1, 'resolved': 0, 'unresolved': 1, 'unavailable': 1},
  'pagination': {'page': 1, 'pageSize': 20, 'total': 2, 'totalPages': 1},
  'items': [
    for (final available in [true, false])
      {
        'unitId': 'aaaaaaaaaaaaaaaaaaaaaaaa',
        'topicId': 'bbbbbbbbbbbbbbbbbbbbbbbb',
        'title': available ? sentenceMistakeText : 'Câu không còn khả dụng',
        'topicName': available
            ? 'Giao tiếp hằng ngày'
            : 'Chủ đề không còn khả dụng',
        'exerciseTypes': ['WATCH_AND_PICK_MEANING', 'ARRANGE_SIGNS'],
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
  test('sentence labels reject missing topic or invalid exercise types', () {
    for (final patch in [
      {'topicName': null},
      {'exerciseTypes': <String>[]},
      {
        'exerciseTypes': ['CAMERA'],
      },
      {
        'exerciseTypes': ['ARRANGE_SIGNS', 'ARRANGE_SIGNS'],
      },
    ]) {
      final json = sentenceMistakesFixture();
      (json['items'] as List).first.addAll(patch);
      expect(() => SentenceMistakesPage.decode(json), throwsFormatException);
    }
  });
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
