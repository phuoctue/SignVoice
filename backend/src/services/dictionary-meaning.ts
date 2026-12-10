import {z} from 'zod';
import type {Types} from 'mongoose';

export const MEANING_SOURCES = ['AI_DRAFT', 'EDITOR', 'IMPORT'] as const;
export const MEANING_STATUSES = ['DRAFT', 'APPROVED'] as const;
export const isPlainMeaning = (value: string) => !/[<>\p{Cc}\p{Cf}\p{Zl}\p{Zp}]|&(?:#x?[\da-f]+|[a-z]+);/iu.test(value);
export const meaningEnInput = z.object({
  text: z.string().trim().min(1).max(300).refine(isPlainMeaning, 'Use plain text without HTML or control characters'),
  source: z.enum(MEANING_SOURCES), status: z.enum(MEANING_STATUSES),
}).strict();
export type MeaningEnInput = z.infer<typeof meaningEnInput>;
export type MeaningEn = MeaningEnInput & {updatedAt: Date; updatedBy?: Types.ObjectId};
export function publicMeaningEn(value?: MeaningEn) {
  if (!value) return undefined;
  return {text: value.text, source: value.source, status: value.status, updatedAt: value.updatedAt};
}
