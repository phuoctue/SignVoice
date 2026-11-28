import 'package:flutter_test/flutter_test.dart';
import 'package:sign_voice/features/learning/learning_copy.dart';

void main() {
  test('placeholder meanings are not treated as definitions', () {
    expect(
      hasLearningDefinition(
        'Mẫu ký hiệu tham khảo cho “X”, theo nhãn trong dataset nguồn.',
      ),
      isFalse,
    );
    expect(hasLearningDefinition('   '), isFalse);
    expect(hasLearningDefinition('Dùng khi chào hỏi.'), isTrue);
  });

  test('quiz mask recognizes both API kinds, notes and unknown sources', () {
    expect(
      learningAnswerMask({'answerMaskKind': 'VIESIGN_BOTTOM_RIGHT'}),
      LearningAnswerMask.vieSign,
    );
    expect(
      learningAnswerMask({'answerMaskKind': 'QIPEDC_TOP_RIGHT'}),
      LearningAnswerMask.qipedc,
    );
    expect(
      learningAnswerMask({'answerMaskKind': null, 'answerMasked': false}),
      LearningAnswerMask.none,
    );
    expect(
      learningAnswerMask({'answerMaskKind': null, 'answerMasked': true}),
      LearningAnswerMask.both,
    );
    expect(
      learningAnswerMask({'answerMasked': false}),
      LearningAnswerMask.both,
    );
    expect(
      learningAnswerMask({'notes': 'Nguồn: VieSign-10K'}),
      LearningAnswerMask.vieSign,
    );
    expect(
      learningAnswerMask({
        'notes': 'Từ điển trong dataset do người vận hành cung cấp',
      }),
      LearningAnswerMask.qipedc,
    );
    expect(
      learningAnswerMask({'notes': 'Nguồn: namwu/ViSignLanguage'}),
      LearningAnswerMask.none,
    );
  });
}
