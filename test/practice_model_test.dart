import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/practice_model.dart';

PracticeWord word(
  String id, {
  String? label,
  String? videoUrl,
  String stage = 'LEARNING',
  List<String> aliases = const [],
}) => PracticeWord(
  id: id,
  label: label ?? id,
  videoUrl: videoUrl ?? '/$id.mp4',
  stage: stage,
  aliases: aliases,
);

List<String> signature(List<PracticeQuestion> questions) => [
  for (final q in questions)
    '${q.target.id}|${q.direction.apiName}|${q.choices.map((c) => c.id).join(' ')}|${q.correctIndex}',
];

void main() {
  test('matches the web generator for the ten-word fixture and seed', () {
    final words = List.generate(10, (i) => word('p$i'));
    expect(
      signature(generatePracticeQuestions(words, 'user|2026-11-28|topic|1')),
      [
        'p0|WORD_TO_VIDEO|p1 p7 p9 p0|3',
        'p9|VIDEO_TO_MEANING|p8 p5 p9 p2|2',
        'p4|WORD_TO_VIDEO|p3 p5 p4 p7|2',
        'p2|VIDEO_TO_MEANING|p2 p9 p8 p0|0',
        'p8|WORD_TO_VIDEO|p8 p9 p6 p2|0',
        'p7|VIDEO_TO_MEANING|p3 p7 p0 p1|1',
        'p5|WORD_TO_VIDEO|p3 p1 p5 p4|2',
        'p3|VIDEO_TO_MEANING|p3 p7 p9 p1|0',
        'p6|WORD_TO_VIDEO|p8 p6 p7 p5|1',
        'p1|VIDEO_TO_MEANING|p8 p7 p2 p1|3',
      ],
    );
  });

  test('200 seeds keep full playable coverage and unambiguous choices', () {
    final page = [
      word('a', label: 'Màu đỏ'),
      word('b', label: 'Màu xanh', aliases: ['Xanh']),
      word('c', label: 'Xanh'),
      word('d', label: 'Đỏ đậm', videoUrl: '/a.mp4'),
      word('e', label: 'Ma\u0300u đo\u0309'),
      word('f', label: 'Màu nâu'),
      word('g', label: 'Màu tím'),
      word('missing', videoUrl: ''),
    ];
    final previous = [
      word('h', stage: 'REMEMBERED'),
      word('i', stage: 'REVIEW'),
      word('j'),
    ];
    final slots = [0, 0, 0, 0];
    final directions = <PracticeDirection>{};
    for (var seed = 0; seed < 200; seed++) {
      final key = 'user|2026-11-29|topic|2|$seed';
      final questions = generatePracticeQuestions(
        page,
        key,
        previousWords: previous,
      );
      expect(
        signature(questions),
        signature(
          generatePracticeQuestions(page, key, previousWords: previous),
        ),
      );
      expect(
        questions.map((q) => q.target.id),
        unorderedEquals('abcdefghi'.split('')),
      );
      for (final q in questions) {
        directions.add(q.direction);
        expect(
          q.choices.map((choice) => choice.videoUrl).toSet(),
          hasLength(4),
        );
        expect(
          q.choices.where((choice) => choice.id == q.target.id),
          hasLength(1),
        );
        expect(q.choices[q.correctIndex], same(q.target));
        final ids = q.choices.map((c) => c.id).toSet();
        expect(ids.containsAll(['a', 'e']), isFalse);
        expect(ids.containsAll(['b', 'c']), isFalse);
        if (q.target.id == 'a' || q.target.id == 'd') {
          expect(q.direction, PracticeDirection.wordToVideo);
        }
        slots[q.correctIndex]++;
      }
    }
    expect(directions, PracticeDirection.values.toSet());
    expect(slots.every((count) => count > 300), isTrue);
  });

  test('sparse pages use prior topic videos and prioritize prior misses', () {
    final current = [word('last-a'), word('last-b')];
    final previous = [
      word('old-a', stage: 'REMEMBERED'),
      word('old-b', stage: 'REMEMBERED'),
      word('old-c', stage: 'REMEMBERED'),
      word('old-d'),
    ];
    final questions = generatePracticeQuestions(
      current,
      'last-page',
      previousWords: previous,
      priorIncorrectIds: ['old-d', 'last-b'],
    );
    expect(questions, hasLength(5));
    expect(questions.take(2).map((q) => q.target.id), ['last-b', 'old-d']);
    expect(generatePracticeQuestions([word('single')], 'small'), isEmpty);
    expect(
      generatePracticeQuestions([
        word('a'),
        word('b'),
        word('c', label: 'b'),
        word('d'),
      ], 'ambiguous'),
      isEmpty,
    );
  });

  test('misses move to the end in order and only first tries score', () {
    final questions = generatePracticeQuestions(
      'abcd'.split('').map(word).toList(),
      'retry',
    );
    expect(
      retryIncorrectQuestions(questions, [
        questions[0].target.id,
        questions[2].target.id,
      ]),
      [questions[1], questions[3], questions[0], questions[2]],
    );
    final results = [
      const PracticeResult(
        'first',
        PracticeDirection.wordToVideo,
        correct: true,
        attempts: 1,
      ),
      const PracticeResult(
        'second',
        PracticeDirection.videoToMeaning,
        correct: true,
        attempts: 2,
      ),
      const PracticeResult(
        'third',
        PracticeDirection.wordToVideo,
        correct: false,
        attempts: 3,
      ),
    ];
    final summary = summarizePracticeResults(results);
    expect(summary.score, 1);
    expect(summary.total, 3);
    expect(summary.words.map((w) => w.remembered), [true, false, false]);
    expect(summary.payload.first.toJson(), {
      'entryId': 'first',
      'correct': true,
      'attempts': 1,
      'direction': 'WORD_TO_VIDEO',
    });
    final repeated = summarizePracticeResults([
      results.first,
      const PracticeResult(
        'first',
        PracticeDirection.videoToMeaning,
        correct: true,
        attempts: 2,
      ),
    ]);
    expect(repeated.words.single.attempts, 3);
    expect(repeated.words.single.remembered, isFalse);
    expect(repeated.score, 0);
  });
}
