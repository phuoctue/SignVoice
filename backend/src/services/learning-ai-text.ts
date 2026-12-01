/** Keep model prose within the same compact format as deterministic tips. */
export function compactLearningText(value: string): boolean {
  if (value.length > 900 || /LM Studio|chưa kết nối|\d+\s*\/\s*\d+|\d+\s*(?:%|từ|câu|chủ đề|điểm)/iu.test(value)) return false;
  const lines = value.split(/\n+/).map(line => line.trim()).filter(Boolean);
  const bullets = lines.filter(line => /^(?:[-*•]|\d+[.)])\s/.test(line));
  const prose = lines.filter(line => !/^(?:[-*•]|\d+[.)])\s/.test(line)).join(' ');
  const sentences = prose.match(/[^.!?…]+[.!?…]*/gu) || [];
  return bullets.length <= 5 && bullets.every(line => line.length <= 160) &&
    sentences.length <= 3 && sentences.every(sentence => sentence.trim().length <= 200);
}
