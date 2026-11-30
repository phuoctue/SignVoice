import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/practice_model.dart';

Map<String, dynamic> sessionFixture({String status = 'OPEN'}) => {
  'sessionId': '0123456789abcdef01234567',
  'status': status,
  'page': 2,
  'expiresAt': '2026-11-30T10:00:00.000Z',
  'remaining': 1,
  'questions': [
    <String, dynamic>{
      'questionId': 'q1',
      'direction': 'WORD_TO_VIDEO',
      'prompt': {'label': 'Xin chào'},
      'options': List.generate(
        4,
        (i) => {
          'optionId': 'o$i',
          'videoUrl': '/$i.mp4',
          'posterUrl': '/$i.jpg',
          'answerMaskKind': i == 0 ? 'QIPEDC_TOP_RIGHT' : null,
          'answerMasked': true,
        },
      ),
      'attempts': 2,
      'lastCorrect': false,
      'solved': false,
      'exhausted': false,
    },
    <String, dynamic>{
      'questionId': 'q2',
      'direction': 'VIDEO_TO_MEANING',
      'prompt': {
        'videoUrl': '/prompt.mp4',
        'posterUrl': '',
        'answerMaskKind': 'VIESIGN_BOTTOM_RIGHT',
        'answerMasked': true,
      },
      'options': List.generate(
        4,
        (i) => {'optionId': 'm$i', 'label': 'Nghĩa $i'},
      ),
      'attempts': 1,
      'lastCorrect': true,
      'solved': true,
      'exhausted': false,
      'correctOptionId': 'm2',
    },
  ],
};

void main() {
  test('reads opaque locked camera placeholders without target metadata', () {
    final json = sessionFixture();
    (json['questions'] as List)[0] = <String, dynamic>{
      'questionId': 'camera-locked',
      'type': 'camera',
      'direction': 'CAMERA',
      'locked': true,
    };
    final camera = PracticeSession.fromJson(json).questions.first;
    expect(camera.entryId, isNull);
    expect(camera.prompt.label, isNull);
    expect(camera.sample, isNull);
    expect(camera.signTemplate, isNull);
  });
  test('reads camera practice items beyond five attempts', () {
    final fixture = sessionFixture();
    final q = (fixture['questions'] as List).first as Map<String, dynamic>;
    q.addAll({
      'type': 'camera',
      'direction': 'CAMERA',
      'entryId': 'word-camera',
      'sample': {'videoUrl': '/sign-media/sample.mp4'},
      'required': true,
      'options': <dynamic>[],
      'attempts': 8,
    });
    final camera = PracticeSession.fromJson(fixture).questions.first;
    expect(camera.direction.apiName, 'CAMERA');
    expect(camera.attempts, 8);
    expect(camera.sample?.videoUrl, '/sign-media/sample.mp4');
  });
  test(
    'reads opaque question and option IDs, both media unions and server state',
    () {
      final session = PracticeSession.fromJson(sessionFixture());
      expect(session.page, 2);
      expect(session.remaining, 1);
      expect(session.questions.first.prompt.label, 'Xin chào');
      expect(session.questions.first.options.first.optionId, 'o0');
      expect(session.questions.first.options.first.content.videoUrl, '/0.mp4');
      expect(
        session.questions.first.options.first.content
            .toMediaRecord()['answerMaskKind'],
        'QIPEDC_TOP_RIGHT',
      );
      expect(
        session.questions.first.options[1].content
            .toMediaRecord()['answerMasked'],
        true,
      );
      expect(session.questions.first.correctOptionId, isNull);
      expect(session.questions.first.attempts, 2);
      expect(
        session.questions.last.direction,
        PracticeDirection.videoToMeaning,
      );
      expect(session.questions.last.correctOptionId, 'm2');
      expect(session.questions.last.solved, true);
    },
  );
  test(
    'uses server verdict, attempts and complete summary without local grading',
    () {
      final answer = PracticeAnswerResult.fromJson({
        'correct': false,
        'attempts': 5,
        'remaining': 1,
        'requeue': false,
        'correctOptionId': 'opaque',
      });
      expect(answer.correct, false);
      expect(answer.attempts, 5);
      expect(answer.requeue, false);
      expect(answer.correctOptionId, 'opaque');
      final summary = PracticeCompleteSummary.fromJson({
        'summary': {'score': 3, 'total': 7},
        'updated': [
          {
            'entryId': 'word',
            'stage': 'REVIEW',
            'nextReviewAt': null,
            'promoted': false,
          },
        ],
      });
      expect(summary.score, 3);
      expect(summary.total, 7);
      expect(summary.updated.single['stage'], 'REVIEW');
    },
  );
}
