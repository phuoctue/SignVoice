/// Returns false for placeholder definitions shipped with the source dataset.
bool hasLearningDefinition(String? value) {
  final text = value?.trim() ?? '';
  return text.isNotEmpty &&
      !RegExp(
        r'mẫu ký hiệu tham khảo|theo nhãn trong dataset|dataset nguồn',
        caseSensitive: false,
      ).hasMatch(text);
}

enum LearningAnswerMask { qipedc, vieSign, both, none }

LearningAnswerMask learningAnswerMask(Map<String, dynamic> word) {
  final kind = word['answerMaskKind'];
  if (kind == 'QIPEDC_TOP_RIGHT') return LearningAnswerMask.qipedc;
  if (kind == 'VIESIGN_BOTTOM_RIGHT') return LearningAnswerMask.vieSign;
  if (kind == null &&
      word.containsKey('answerMaskKind') &&
      word['answerMasked'] == false) {
    return LearningAnswerMask.none;
  }
  final source = '${word['source'] ?? ''} ${word['notes'] ?? ''}'.toLowerCase();
  if (source.contains('viesign-10k')) return LearningAnswerMask.vieSign;
  if (source.contains('qipedc') ||
      source.contains('từ điển trong dataset do người vận hành cung cấp')) {
    return LearningAnswerMask.qipedc;
  }
  if (source.contains('namwu/visignlanguage') ||
      source.contains('khangcn/video_vsl')) {
    return LearningAnswerMask.none;
  }
  return LearningAnswerMask.both;
}
