import {z} from 'zod';

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'Mã không hợp lệ.');
const page = z.coerce.number({error: 'Trang phải là số.'}).int().min(1, 'Trang phải từ 1 trở lên.').max(100000, 'Trang quá lớn.').default(1);
const limit = z.coerce.number({error: 'Giới hạn phải là số.'}).int().min(1, 'Giới hạn tối thiểu là 1.').max(50, 'Mỗi trang tối đa 50 mục.').default(20);
const search = z.string().trim().max(100, 'Từ khóa tối đa 100 ký tự.').optional().transform(value => value || undefined);
export const topicStatusValues = ['PUBLISHED', 'HIDDEN'] as const;

export const adminLearningOverviewSchema = z.object({query: z.object({}).passthrough()});
export const adminLearningTopicListSchema = z.object({query: z.object({
  page, limit, search, status: z.enum(topicStatusValues, {error: 'Trạng thái chỉ nhận PUBLISHED hoặc HIDDEN.'}).optional(),
}).passthrough()});
export const adminLearningLearnerListSchema = z.object({query: z.object({page, limit, search}).passthrough()});
export const adminLearningUserIdSchema = z.object({params: z.object({userId: objectId})});
export const adminLearningTopicPatchSchema = z.object({params: z.object({id: objectId}), body: z.strictObject({
  title: z.string().trim().min(2, 'Tên chủ đề tối thiểu 2 ký tự.').max(50, 'Tên chủ đề tối đa 50 ký tự.'),
  description: z.string().trim().max(500, 'Mô tả tối đa 500 ký tự.'),
  status: z.enum(topicStatusValues, {error: 'Trạng thái chỉ nhận PUBLISHED hoặc HIDDEN.'}),
  order: z.number({error: issue => issue.input === undefined ? 'Required' : 'Thứ tự phải là số nguyên.'}).int('Thứ tự phải là số nguyên.').min(0, 'Thứ tự từ 0 trở lên.').max(1000000, 'Thứ tự quá lớn.'),
}, {error: issue => issue.code === 'unrecognized_keys' ? 'Chỉ được sửa title, description, status, order.' : undefined})
  .partial().refine(body => Object.keys(body).length > 0, 'Chưa có thay đổi nào.')});
