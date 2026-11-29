enum PracticeDirection {
  wordToVideo('WORD_TO_VIDEO'),
  videoToMeaning('VIDEO_TO_MEANING');

  const PracticeDirection(this.apiName);
  final String apiName;
}

class PracticeWord {
  const PracticeWord({
    required this.id,
    required this.label,
    required this.videoUrl,
    required this.stage,
    this.aliases = const [],
  });

  final String id, label, videoUrl, stage;
  final List<String> aliases;
}

class PracticeQuestion {
  const PracticeQuestion(
    this.target,
    this.choices,
    this.direction,
    this.correctIndex,
  );

  final PracticeWord target;
  final List<PracticeWord> choices;
  final PracticeDirection direction;
  final int correctIndex;
}

class PracticeResult {
  const PracticeResult(
    this.entryId,
    this.direction, {
    required this.correct,
    required this.attempts,
  });

  factory PracticeResult.fromJson(Map<String, dynamic> json) => PracticeResult(
    json['entryId'] as String,
    PracticeDirection.values.firstWhere(
      (value) => value.apiName == json['direction'],
    ),
    correct: json['correct'] as bool,
    attempts: json['attempts'] as int,
  );

  final String entryId;
  final PracticeDirection direction;
  final bool correct;
  final int attempts;

  Map<String, dynamic> toJson() => {
    'entryId': entryId,
    'direction': direction.apiName,
    'correct': correct,
    'attempts': attempts,
  };
}

typedef PracticeWordResult = ({
  String entryId,
  bool remembered,
  int attempts,
  List<PracticeResult> results,
});

typedef PracticeSummary = ({
  int score,
  int total,
  List<PracticeWordResult> words,
  List<PracticeResult> payload,
});

PracticeSummary summarizePracticeResults(Iterable<PracticeResult> results) {
  final groups = <String, List<PracticeResult>>{};
  for (final row in results) {
    (groups[row.entryId] ??= []).add(row);
  }
  final words = [
    for (final group in groups.entries)
      (
        entryId: group.key,
        remembered: group.value.every(
          (row) => row.correct && row.attempts == 1,
        ),
        attempts: group.value.fold(0, (count, row) => count + row.attempts),
        results: group.value,
      ),
  ];
  return (
    score: words.where((word) => word.remembered).length,
    total: words.length,
    words: words,
    payload: words.expand((word) => word.results).toList(),
  );
}

List<PracticeQuestion> retryIncorrectQuestions(
  List<PracticeQuestion> questions,
  Iterable<String> incorrectIds,
) {
  final missed = incorrectIds.toSet();
  return [
    ...questions.where((q) => !missed.contains(q.target.id)),
    ...questions.where((q) => missed.contains(q.target.id)),
  ];
}

/// Matches the web topic-study generator for the same seed and input order.
List<PracticeQuestion> generatePracticeQuestions(
  List<PracticeWord> pageWords,
  String seed, {
  List<PracticeWord> previousWords = const [],
  Iterable<String> priorIncorrectIds = const [],
  List<PracticeWord> extraDistractors = const [],
}) {
  final targets = pageWords.where((word) => word.videoUrl.isNotEmpty).toList();
  final byId = {
    for (final word in [...previousWords, ...extraDistractors, ...pageWords])
      if (word.videoUrl.isNotEmpty) word.id: word,
  };
  final candidates = byId.values;
  if (candidates.map((word) => word.videoUrl).toSet().length < 4) return [];
  final random = _seededRandom(seed);
  final pageIds = pageWords.map((word) => word.id).toSet();
  final extraIds = extraDistractors.map((word) => word.id).toSet();
  final prior = candidates.where((word) => !pageIds.contains(word.id));
  final reviewPool = prior.where((word) => !extraIds.contains(word.id));
  final missedIds = priorIncorrectIds.toSet();
  final missedReview = _shuffle(
    reviewPool.where((word) => missedIds.contains(word.id)),
    random,
  );
  final rememberedReview = _shuffle(
    reviewPool.where(
      (word) => word.stage != 'LEARNING' && !missedIds.contains(word.id),
    ),
    random,
  );
  final reviewTargets = [...missedReview, ...rememberedReview].take(3).toList();
  final pageTargets = [
    ..._shuffle(targets.where((word) => missedIds.contains(word.id)), random),
    ..._shuffle(targets.where((word) => !missedIds.contains(word.id)), random),
  ];
  final scheduled = [
    for (final (index, word) in pageTargets.indexed) ...[
      word,
      if (index < reviewTargets.length) reviewTargets[index],
    ],
    ...reviewTargets.skip(pageTargets.length),
  ];
  final questions = <PracticeQuestion>[];
  final labels = {
    for (final word in candidates)
      word.id: [
        word.label,
        ...word.aliases,
      ].map(_normalizeLabel).where((label) => label.isNotEmpty).toSet(),
  };
  final names = {
    for (final word in candidates) word.id: _normalizeLabel(word.label),
  };
  final videos = <String, int>{};
  for (final word in candidates) {
    videos.update(word.videoUrl, (count) => count + 1, ifAbsent: () => 1);
  }
  final preferred = candidates.where((word) => pageIds.contains(word.id));
  for (final target in scheduled) {
    final pool = [
      ..._rankedShuffle(target, preferred, names, random),
      ..._rankedShuffle(target, prior, names, random),
    ];
    final choices = _pickChoices(pool, [target], labels);
    if (choices == null) continue;
    final shuffled = _shuffle(choices, random);
    final direction = questions.length.isEven || videos[target.videoUrl]! > 1
        ? PracticeDirection.wordToVideo
        : PracticeDirection.videoToMeaning;
    questions.add(
      PracticeQuestion(target, shuffled, direction, shuffled.indexOf(target)),
    );
  }
  return questions.any((q) => pageIds.contains(q.target.id)) ? questions : [];
}

List<PracticeWord>? _pickChoices(
  List<PracticeWord> candidates,
  List<PracticeWord> used,
  Map<String, Set<String>> labels, [
  int start = 0,
]) {
  const choiceCount = 4;
  if (used.length == choiceCount) return used;
  final usedLabels = used.expand((word) => labels[word.id]!).toSet();
  for (
    var i = start;
    i <= candidates.length - (choiceCount - used.length);
    i++
  ) {
    final candidate = candidates[i];
    if (used.any((word) => word.videoUrl == candidate.videoUrl) ||
        labels[candidate.id]!.any(usedLabels.contains)) {
      continue;
    }
    final result = _pickChoices(
      candidates,
      [...used, candidate],
      labels,
      i + 1,
    );
    if (result != null) return result;
  }
  return null;
}

List<PracticeWord> _rankedShuffle(
  PracticeWord target,
  Iterable<PracticeWord> words,
  Map<String, String> names,
  double Function() random,
) {
  final left = names[target.id]!;
  final firstToken = left.split(' ').first;
  final groups = <int, List<PracticeWord>>{};
  for (final word in words) {
    final right = names[word.id]!;
    final rank =
        (right.split(' ').first == firstToken ? 100 : 0) -
        (left.length - right.length).abs();
    (groups[rank] ??= []).add(word);
  }
  final ranks = groups.keys.toList()..sort((a, b) => b.compareTo(a));
  return [for (final rank in ranks) ..._shuffle(groups[rank]!, random)];
}

List<T> _shuffle<T>(Iterable<T> words, double Function() random) {
  final result = words.toList();
  for (var i = result.length - 1; i > 0; i--) {
    final other = (random() * (i + 1)).floor();
    final word = result[i];
    result[i] = result[other];
    result[other] = word;
  }
  return result;
}

const _uint32Mask = 0xffffffff;

// JavaScript Math.imul keeps only 32 bits. Split the multiplier for Dart web too.
int _multiply32(int a, int b) =>
    ((a * (b & 0xffff)) + (((a * (b >>> 16)) & 0xffff) << 16)) & _uint32Mask;

double Function() _seededRandom(String seed) {
  var state = 2166136261;
  for (final unit in seed.codeUnits) {
    state = _multiply32(state ^ unit, 16777619);
  }
  return () {
    state = (state + 0x6d2b79f5) & _uint32Mask;
    var value = _multiply32(state ^ (state >>> 15), state | 1);
    value ^=
        (value + _multiply32(value ^ (value >>> 7), value | 61)) & _uint32Mask;
    return ((value ^ (value >>> 14)) & _uint32Mask) / 4294967296;
  };
}

// Compose Vietnamese vowels so imported decomposed labels match the same word.
final _vietnameseCompositions = {
  for (final (base, shape, vowels) in [
    ('a', '', 'aàáảãạ'),
    ('a', '\u0306', 'ăằắẳẵặ'),
    ('a', '\u0302', 'âầấẩẫậ'),
    ('e', '', 'eèéẻẽẹ'),
    ('e', '\u0302', 'êềếểễệ'),
    ('i', '', 'iìíỉĩị'),
    ('o', '', 'oòóỏõọ'),
    ('o', '\u0302', 'ôồốổỗộ'),
    ('o', '\u031b', 'ơờớởỡợ'),
    ('u', '', 'uùúủũụ'),
    ('u', '\u031b', 'ưừứửữự'),
    ('y', '', 'yỳýỷỹỵ'),
  ])
    for (final (i, tone) in [
      '',
      '\u0300',
      '\u0301',
      '\u0309',
      '\u0303',
      '\u0323',
    ].indexed) ...{
      '$base$shape$tone': vowels[i],
      '${vowels[0]}$tone': vowels[i],
      '$base$tone$shape': vowels[i],
    },
};

final _combiningVowel = RegExp(
  r'.[\u0300\u0301\u0302\u0303\u0306\u0309\u031b\u0323]+',
);
final _labelSpacing = RegExp(r'[_\s]+', unicode: true);

String _normalizeLabel(String label) => label
    .toLowerCase()
    .replaceAllMapped(
      _combiningVowel,
      (match) => _vietnameseCompositions[match[0]] ?? match[0]!,
    )
    .replaceAll(_labelSpacing, ' ')
    .trim();
