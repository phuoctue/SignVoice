export type AnswerMaskKind = 'QIPEDC_TOP_RIGHT' | 'VIESIGN_BOTTOM_RIGHT';

export function entryAnswerMaskKind(notes: string): AnswerMaskKind | null {
  const source = notes.normalize('NFC');
  if (/\bVieSign-10K\b/iu.test(source)) return 'VIESIGN_BOTTOM_RIGHT';
  if (/\bQIPEDC\b|Từ điển trong dataset do người vận hành cung cấp/iu.test(source)) return 'QIPEDC_TOP_RIGHT';
  return null;
}

export function entryAnswerMask(notes: string) {
  const answerMaskKind = entryAnswerMaskKind(notes);
  // With no recognized source, request both masks through the compatibility flag.
  const answerMasked = answerMaskKind !== null || !/namwu\/ViSignLanguage|KhangCN\/Video_VSL/iu.test(notes);
  return { answerMaskKind, answerMasked };
}
