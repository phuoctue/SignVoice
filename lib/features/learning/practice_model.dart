enum PracticeDirection {
  wordToVideo('WORD_TO_VIDEO'),
  videoToMeaning('VIDEO_TO_MEANING'),
  camera('CAMERA');

  const PracticeDirection(this.apiName);
  final String apiName;
}

/// Text/video content is supplied by the server without target entry IDs.
class PracticeContent {
  PracticeContent.fromJson(Map<String, dynamic> json)
    : label = json['label'] as String?,
      videoUrl = json['videoUrl'] as String?,
      posterUrl = json['posterUrl'] as String?,
      answerMaskKind = json['answerMaskKind'] as String?,
      answerMasked = json['answerMasked'] as bool?;

  final String? label, videoUrl, posterUrl, answerMaskKind;
  final bool? answerMasked;

  Map<String, dynamic> toMediaRecord() => {
    'videoUrl': videoUrl,
    'thumbnailUrl': posterUrl,
    'answerMaskKind': answerMaskKind,
    'answerMasked': answerMasked,
  };
}

class PracticeOption {
  PracticeOption.fromJson(Map<String, dynamic> json)
    : optionId = json['optionId'] as String,
      content = PracticeContent.fromJson(json);

  final String optionId;
  final PracticeContent content;
}

class PracticeQuestion {
  PracticeQuestion.fromJson(Map<String, dynamic> json)
    : locked = json['locked'] == true,
      sample = json['locked'] != true && json['sample'] is Map
          ? PracticeContent.fromJson(
              Map<String, dynamic>.from(json['sample'] as Map),
            )
          : null,
      cameraExempt = json['cameraExempt'] == true,
      entryId = json['locked'] == true ? null : json['entryId'] as String?,
      requiredCamera = json['required'] == true,
      signTemplate = json['locked'] == true
          ? null
          : json['signTemplate'] as Map?,
      questionId = json['questionId'] as String,
      direction = PracticeDirection.values.firstWhere(
        (value) => value.apiName == json['direction'],
      ),
      prompt = PracticeContent.fromJson(
        json['locked'] == true
            ? <String, dynamic>{}
            : Map<String, dynamic>.from(json['prompt'] as Map),
      ),
      options = (json['locked'] == true ? <dynamic>[] : json['options'] as List)
          .map(
            (row) =>
                PracticeOption.fromJson(Map<String, dynamic>.from(row as Map)),
          )
          .toList(growable: false),
      attempts = json['locked'] == true ? 0 : json['attempts'] as int,
      lastCorrect = json['lastCorrect'] as bool?,
      solved = json['locked'] == true ? false : json['solved'] as bool,
      exhausted = json['locked'] == true ? false : json['exhausted'] as bool,
      correctOptionId = json['correctOptionId'] as String?;

  final PracticeContent? sample;
  final String? entryId;
  final bool requiredCamera, cameraExempt, locked;
  final Map? signTemplate;
  final String questionId;
  final PracticeDirection direction;
  final PracticeContent prompt;
  final List<PracticeOption> options;
  final int attempts;
  final bool? lastCorrect;
  final bool solved, exhausted;
  final String? correctOptionId;
}

class PracticeSession {
  PracticeSession.fromJson(Map<String, dynamic> json)
    : cameraRequired =
          json['cameraRequired'] as bool? ??
          (json['questions'] as List).any(
            (row) =>
                row is Map &&
                row['direction'] == 'CAMERA' &&
                row['required'] == true,
          ),
      sessionId = json['sessionId'] as String,
      status = json['status'] as String,
      page = json['page'] as int,
      expiresAt = DateTime.parse(json['expiresAt'] as String),
      remaining = json['remaining'] as int,
      questions = (json['questions'] as List)
          .map(
            (row) => PracticeQuestion.fromJson(
              Map<String, dynamic>.from(row as Map),
            ),
          )
          .toList(growable: false);

  final bool cameraRequired;
  final String sessionId, status;
  final int page, remaining;
  final DateTime expiresAt;
  final List<PracticeQuestion> questions;
}

class PracticeAnswerResult {
  PracticeAnswerResult.fromJson(Map<String, dynamic> json)
    : correct = json['correct'] as bool,
      attempts = json['attempts'] as int,
      requeue = json['requeue'] as bool,
      remaining = json['remaining'] as int,
      correctOptionId = json['correctOptionId'] as String?;

  final bool correct, requeue;
  final int attempts, remaining;
  final String? correctOptionId;
}

class PracticeCompleteSummary {
  PracticeCompleteSummary.fromJson(Map<String, dynamic> json)
    : score = (json['summary'] as Map)['score'] as int,
      total = (json['summary'] as Map)['total'] as int,
      updated = (json['updated'] as List)
          .map((row) => Map<String, dynamic>.from(row as Map))
          .toList(growable: false);

  final int score, total;
  final List<Map<String, dynamic>> updated;
}
