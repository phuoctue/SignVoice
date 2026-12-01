import { describe, expect, it } from 'vitest';
import { compactLearningText } from '../src/services/learning-ai-text';

describe('compact learning tips', () => {
  it('allows three short sentences plus five short bullets', () => {
    expect(compactLearningText('Xem lại mẫu. Che đáp án. Thử nhớ nghĩa.\n- Chào hỏi\n- Gia đình\n- Ăn uống\n- Trường học\n- Bạn bè')).toBe(true);
  });
  it.each(['Một. Hai. Ba. Bốn.', '- a\n- b\n- c\n- d\n- e\n- f', '1) a\n2) b\n3) c\n4) d\n5) e\n6) f', 'a'.repeat(201), 'LM Studio chưa kết nối.', 'Bạn đã nhớ 12 từ.', 'Đạt 50%.'])('rejects verbose text, stats or technical jargon: %s', value => {
    expect(compactLearningText(value)).toBe(false);
  });
});
