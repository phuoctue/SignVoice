import { z } from 'zod';
import {meaningEnInput} from '../services/dictionary-meaning';
import { UserRole, AccountStatus } from '../models/User.model';
import { CategoryStatus } from '../models/Category.model';
import { DifficultyLevel, EntryStatus } from '../models/DictionaryEntry.model';
import { permissions } from '../models/Role.model';
import { httpUrl } from './user-data.validation';
import {REVIEW_STATUSES, RIGHTS_STATES, ORIGINAL_SOURCES} from '../services/editorial-metadata';

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid ID');
const email = z.string().trim().toLowerCase().email();
const displayName = z.string().trim().min(2).max(50);
export const adminListSchema = z.object({ query: z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  role: z.nativeEnum(UserRole).optional(),
  customRoleId: objectId.optional(),
  status: z.string().max(20).optional(),
}).passthrough() });
export const adminCreateUserSchema = z.object({body:z.object({
  email, displayName,
  password: z.string().min(8).max(128).regex(/[a-zA-Z]/).regex(/[0-9]/),
  role: z.nativeEnum(UserRole).default(UserRole.USER),
  customRoleId:objectId.optional(),
}).strict()});
export const adminUpdateUserSchema = z.object({params:z.object({id:objectId}),body:z.object({
  email, displayName, role:z.nativeEnum(UserRole), status:z.nativeEnum(AccountStatus),
  customRoleId:objectId.nullable(),
}).partial().strict().refine(body=>Object.keys(body).length>0,'No changes provided')});
export const adminIdSchema = z.object({params:z.object({id:objectId})});
export const adminResetPasswordSchema = z.object({params:z.object({id:objectId}),body:z.object({
  newPassword:z.string().min(8).max(128).regex(/[a-zA-Z]/).regex(/[0-9]/),
}).strict()});
export const adminSessionIdSchema = z.object({params:z.object({sessionId:objectId})});
const roleFields=z.object({
  name:z.string().trim().min(2).max(50),
  key:z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9_]{1,39}$/).refine(key=>!['ADMIN','STAFF','USER'].includes(key),'Reserved role key'),
  description:z.string().trim().max(500).optional(),
  permissions:z.array(z.enum(permissions)).max(permissions.length).transform(value=>[...new Set(value)]),
});
export const adminCreateRoleSchema=z.object({body:roleFields.strict()});
export const adminUpdateRoleSchema=z.object({params:z.object({id:objectId}),body:roleFields.partial().strict().refine(body=>Object.keys(body).length>0,'No changes provided')});

const dictionaryMediaUrl = z.union([httpUrl, z.string().max(2000).startsWith('/sign-media/')]);
const dictionaryFields = z.object({
  word:z.string().trim().min(1).max(200),
  definition:z.string().trim().min(5).max(2000),
  meaningEn: meaningEnInput.optional(),
  videoUrl:dictionaryMediaUrl,
  categoryId:objectId,
  thumbnailUrl:z.union([dictionaryMediaUrl,z.literal('')]).optional(),
  imageUrls:z.array(dictionaryMediaUrl).max(10).optional(),
  difficulty:z.nativeEnum(DifficultyLevel).optional(),
  tags:z.array(z.string().trim().min(1).max(50)).max(20).optional(),
  usageExample:z.string().trim().max(1000).optional(),
  instructionText:z.string().trim().max(2000).optional(),
  learningGoal:z.string().trim().max(2000).optional(),
  socialUse:z.string().trim().max(2000).optional(),
  notes:z.string().trim().max(1000).optional(),
  rejectionReason:z.string().trim().max(500).optional(),
  status:z.nativeEnum(EntryStatus).optional(),
});
export const adminCreateDictionarySchema = z.object({body:dictionaryFields.strict()});
export const staffCreateDictionarySchema = z.object({body:dictionaryFields.omit({status:true}).strict()});
export const staffUpdateDictionarySchema = z.object({params:z.object({id:objectId}),body:dictionaryFields.omit({status:true}).partial().strict()});
export const adminUpdateDictionarySchema = z.object({params:z.object({id:objectId}),body:dictionaryFields.partial().strict().refine(body=>Object.keys(body).length>0,'No changes provided')});

// Match the content pipeline's plain-text policy; reject encoded HTML and URLs too.
const unsafeContent = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>]|&(?:#x?[\da-f]+|[a-z]+);|\b(?:[a-z][a-z\d+.-]*:\/\/|mailto:|data:|javascript:|www\.)|[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.(?:[\p{L}]{2,63}|xn--[\p{L}\p{N}-]{2,59})(?![\p{L}\p{N}-])/iu;
const plainContent = (max: number, min = 0) => z.string().trim().min(min).max(max)
  .refine(value => !unsafeContent.test(value), 'Use plain text without HTML, URLs or control characters');
export const adminReviewContentSchema = z.object({
  params: z.object({id: objectId}),
  body: z.object({
    definition: plainContent(300, 5).optional(),
    meaningEn: meaningEnInput.optional(),
    usageExample: plainContent(200).optional(),
    markReviewed: z.boolean().optional(),
    expectedVersion: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER - 1).optional(),
    status: z.enum(REVIEW_STATUSES).optional(),
    checklist: z.object({meaning: z.boolean(), example: z.boolean(), videoMatch: z.boolean(), rights: z.boolean()}).strict().optional(),
    note: plainContent(1000).optional(),
    mediaRights: z.object({state: z.enum(RIGHTS_STATES), evidenceRef: z.string().trim().min(1).max(2000).optional()}).strict().optional(),
  }).strict().refine(body => Object.keys(body).some(key => !['expectedVersion', 'markReviewed'].includes(key)) || body.markReviewed === true, 'No changes provided'),
});
export const adminContentReviewListSchema = z.object({query: z.object({
  page: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.number().int().max(1000000)).prefault('1'),
  limit: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.number().int().max(50)).prefault('20'),
  pageSize: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.number().int().max(50)).optional(),
  cursor: z.string().min(1).max(1000).optional(),
  reviewStatus: z.enum(REVIEW_STATUSES).optional(),
  meaningEnStatus: z.enum(['DRAFT', 'APPROVED']).optional(),
  meaningEnSource: z.enum(['AI_DRAFT', 'EDITOR', 'IMPORT']).optional(),
  rights: z.enum(RIGHTS_STATES).optional(),
  source: z.enum(ORIGINAL_SOURCES).optional(),
  sort: z.enum(['priority', 'updatedAt']).default('priority'),
  needsReview: z.enum(['true', 'false']).optional(),
  contentSource: z.enum(['AI_DRAFT', 'HUMAN', 'UNKNOWN']).optional(),
  category: objectId.optional(),
  search: z.string().trim().max(100).optional(),
}).strict()});
const categoryFields = z.object({
  parentId:objectId.nullable().optional(),
  name:z.string().trim().min(2).max(50),
  slug:z.string().trim().min(1).max(80).regex(/^[a-z0-9-]+$/),
  description:z.string().trim().max(500).optional(),
  icon:z.string().trim().max(50).optional(),
  sortOrder:z.number().int().min(0).max(10000).optional(),
  status:z.nativeEnum(CategoryStatus).optional(),
});
export const adminCreateCategorySchema = z.object({body:categoryFields.strict()});
export const adminUpdateCategorySchema = z.object({params:z.object({id:objectId}),body:categoryFields.partial().strict().refine(body=>Object.keys(body).length>0,'No changes provided')});
