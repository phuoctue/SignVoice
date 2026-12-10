import mongoose, { ClientSession, Types } from 'mongoose';
import { DictionaryEntry, EntryStatus } from '../models/DictionaryEntry.model';
import { Category } from '../models/Category.model';
import { Favorite } from '../models/Favorite.model';
import { SearchHistory } from '../models/SearchHistory.model';
import { AuditLog, AuditAction } from '../models/AuditLog.model';
import { AppError } from '../common/errors/AppError';
import {validateManagedMedia} from './managed-media-validation.service';
import {Checklist, editorialMetadata, emptyChecklist, MediaRights, REVIEW_STATUSES} from './editorial-metadata';
import {meaningEnInput, MeaningEnInput} from './dictionary-meaning';
type Actor = {id: Types.ObjectId; role: string; permissions: readonly string[]};
const missing = () => new AppError('Không tìm thấy nội dung.', 404, 'NOT_FOUND');
async function categories(session: ClientSession, ids: string[], requiredActive?: string) {
  for (const id of [...new Set(ids)].sort()) {
    const item = await Category.findOneAndUpdate({_id: id}, {$inc: {mutationVersion: 1}}, {session, returnDocument: 'after'});
    if (!item || (id === requiredActive && item.status !== 'ACTIVE')) throw new AppError('Cần chọn danh mục đang hoạt động.', 400, 'CATEGORY_NOT_FOUND');
  }
}
async function counts(session: ClientSession, ids: string[]) {
  for (const id of [...new Set(ids)]) {
    const wordCount = await DictionaryEntry.countDocuments({categoryId: id, status: EntryStatus.PUBLISHED}).session(session);
    await Category.updateOne({_id: id}, {$set: {wordCount}}, {session});
  }
}
async function audit(session: ClientSession, actor: Actor, id: Types.ObjectId, action: AuditAction, details?: Record<string, unknown>) {
  await AuditLog.create([{userId: actor.id, actorRole: actor.role, action, resourceType: 'DictionaryEntry', resourceId: id, details}], {session});
}
export async function writeContent(actor: Actor, body: Record<string, unknown>, id?: string, decision = false) {
  body = {...body, ...(body.meaningEn === undefined ? {} : {
    meaningEn: {...meaningEnInput.parse(body.meaningEn), updatedAt: new Date(), updatedBy: actor.id},
  })};
  await validateManagedMedia(body);
  return mongoose.connection.transaction(async session => {
    const existing = id ? await DictionaryEntry.findById(id).session(session) : null;
    if (id && !existing) throw missing();
    const publishes = actor.permissions.includes('content:publish');
    if (existing && !publishes && !actor.permissions.includes('admin:access') &&
        (String(existing.createdBy) !== String(actor.id) || existing.status !== 'DRAFT')) {
      throw new AppError('Bạn chỉ được sửa bản nháp do mình tạo.', 403, 'AUTH_FORBIDDEN');
    }
    const status = (body.status ?? existing?.status ?? EntryStatus.DRAFT) as EntryStatus;
    if (!publishes && (status === EntryStatus.PUBLISHED || existing?.status === EntryStatus.PUBLISHED)) {
      throw new AppError('Bạn không có quyền quản lý nội dung đã xuất bản.', 403, 'AUTH_FORBIDDEN');
    }
    if (decision && existing && (existing.status !== EntryStatus.DRAFT || existing.moderationDecision === 'REJECTED')) {
      throw new AppError('Mục từ đã được xử lý. Hãy tải lại trạng thái mới.', 409, 'CONTENT_DECISION_CONFLICT');
    }
    const oldCategory = existing ? String(existing.categoryId) : undefined;
    const reviewFields = ['word', 'definition', 'usageExample', 'instructionText', 'learningGoal', 'socialUse', 'videoUrl', 'thumbnailUrl', 'imageUrls', 'notes', 'tags', 'categoryId'];
    const contentChanged = existing && reviewFields.some(key => body[key] !== undefined &&
      JSON.stringify(body[key]) !== JSON.stringify(existing.get(key)));
    const reviewInvalidated = Boolean(contentChanged && existing?.editorialReview?.status === 'APPROVED');
    if (existing && (contentChanged || body.meaningEn !== undefined)) {
      const metadata = editorialMetadata(existing);
      existing.provenance = metadata.provenance;
      existing.mediaRights = metadata.mediaRights;
      existing.editorialReview = {...metadata.editorialReview, version: metadata.editorialReview.version + 1,
        ...(reviewInvalidated ? {status: 'UNREVIEWED', checklist: emptyChecklist()} : {})};
    }
    const category = String(body.categoryId ?? existing?.categoryId);
    const ids = oldCategory ? [oldCategory, category] : [category];
    await categories(session, ids, category);
    let result;
    if (existing && decision) {
      result = await DictionaryEntry.findOneAndUpdate({_id: existing._id, status: EntryStatus.DRAFT,
        moderationDecision: {$ne: 'REJECTED'}}, {$set: {...body, lastModifiedBy: actor.id,
        ...(contentChanged ? {provenance: existing.provenance, editorialReview: existing.editorialReview, mediaRights: existing.mediaRights} : {}),
        contentReview: {...existing.contentReview, needsReview: status !== EntryStatus.PUBLISHED, reviewedAt: new Date(), reviewedBy: actor.id},
        moderationDecision: status === EntryStatus.PUBLISHED ? 'APPROVED' : 'REJECTED',
        ...(status === EntryStatus.PUBLISHED ? {publishedAt: new Date()} : {})}}, {returnDocument: 'after', runValidators: true, session});
      if (!result) throw new AppError('Mục từ đã được xử lý. Hãy tải lại trạng thái mới.', 409, 'CONTENT_DECISION_CONFLICT');
    } else if (existing) {
      const previousStatus = existing.status;
      Object.assign(existing, body, {lastModifiedBy: actor.id});
      // An edited rejection is a new draft eligible for another moderation decision.
      if (status === EntryStatus.DRAFT) existing.moderationDecision = undefined;
      if (status === EntryStatus.PUBLISHED && previousStatus !== status) existing.publishedAt = new Date();
      result = await existing.save({session});
    } else {
      [result] = await DictionaryEntry.create([{...body, status, createdBy: actor.id, lastModifiedBy: actor.id}], {session});
    }
    await counts(session, ids);
    await audit(session, actor, result._id, id ? AuditAction.ENTRY_UPDATE : AuditAction.ENTRY_CREATE,
      contentChanged ? {unversionedWrite: true, reviewInvalidated, ...(reviewInvalidated ? {reason: 'CONTENT_CHANGED'} : {})} : undefined);
    return result;
  });
}
export async function removeContent(actor: Actor, id: string) {
  await mongoose.connection.transaction(async session => {
    const entry = await DictionaryEntry.findById(id).session(session);
    if (!entry) throw missing();
    if (!actor.permissions.includes('content:publish') &&
        (entry.status === EntryStatus.PUBLISHED || (!actor.permissions.includes('admin:access') && String(entry.createdBy) !== String(actor.id)))) {
      throw new AppError('Bạn không có quyền xóa nội dung này.', 403, 'AUTH_FORBIDDEN');
    }
    const category = String(entry.categoryId);
    await categories(session, [category]);
    await DictionaryEntry.deleteOne({_id: id}, {session});
    await Favorite.deleteMany({entryId: id}, {session});
    await SearchHistory.deleteMany({entryId: id}, {session});
    await DictionaryEntry.updateMany({'relatedWords.entryId': id}, {$pull: {relatedWords: {entryId: entry._id}}}, {session});
    await counts(session, [category]);
    await audit(session, actor, entry._id, AuditAction.ENTRY_DELETE);
  });
}

export async function reviewContent(actor: Actor, id: string, body: {definition?: string; meaningEn?: MeaningEnInput; usageExample?: string; markReviewed?: boolean;
  expectedVersion?: number; status?: typeof REVIEW_STATUSES[number]; checklist?: Checklist; note?: string; mediaRights?: MediaRights}) {
  return mongoose.connection.transaction(async session => {
    const entry = await DictionaryEntry.findById(id).session(session);
    if (!entry) throw missing();
    // Content review must preserve the existing edit/publish authorization boundary.
    if (!actor.permissions.includes('content:publish') && (entry.status === EntryStatus.PUBLISHED ||
        (!actor.permissions.includes('admin:access') && (String(entry.createdBy) !== String(actor.id) || entry.status !== EntryStatus.DRAFT)))) {
      throw new AppError('Not authorized to edit this content.', 403, 'AUTH_FORBIDDEN');
    }
    const metadata = editorialMetadata(entry);
    const previous = metadata.editorialReview;
    if (body.expectedVersion !== undefined && body.expectedVersion !== previous.version) {
      throw new AppError('Content review changed. Reload before saving.', 409, 'CONTENT_REVIEW_CONFLICT');
    }
    const fields: string[] = [];
    const meaningOnly = body.meaningEn !== undefined && Object.keys(body).every(key => ['meaningEn', 'expectedVersion'].includes(key));
    const changed = body.definition !== undefined && body.definition !== entry.definition ||
      body.usageExample !== undefined && body.usageExample !== entry.usageExample;
    const reviewInvalidated = changed && previous.status === 'APPROVED';
    if (body.markReviewed && body.status && body.status !== 'APPROVED') {
      throw new AppError('Conflicting review decisions.', 422, 'CONTENT_REVIEW_INVALID');
    }
    const status = body.markReviewed ? 'APPROVED' : body.status ?? (reviewInvalidated ? 'UNREVIEWED' : previous.status);
    const checklist = body.checklist ?? (reviewInvalidated ? emptyChecklist() : previous.checklist);
    const mediaRights = body.mediaRights ?? metadata.mediaRights;
    if (!meaningOnly && status === 'APPROVED' && (!Object.values(checklist).every(Boolean) || !entry.videoUrl || entry.referenceMissing ||
        !['OWNER_APPROVED', 'CLEARED'].includes(mediaRights.state) || !mediaRights.evidenceRef?.trim())) {
      throw new AppError('Approval requires four checks, video and resolved rights with an evidence reference.', 422, 'CONTENT_REVIEW_INVALID');
    }
    if (body.meaningEn !== undefined) {
      entry.meaningEn = {...meaningEnInput.parse(body.meaningEn), updatedAt: new Date(), updatedBy: actor.id};
      fields.push('meaningEn');
    }
    if (body.definition !== undefined) { entry.definition = body.definition; fields.push('definition'); }
    if (body.usageExample !== undefined) { entry.usageExample = body.usageExample; fields.push('usageExample'); }
    if (!meaningOnly) {
      entry.contentSource = 'HUMAN';
      entry.contentReview = {needsReview: false, reviewedAt: new Date(), reviewedBy: actor.id};
    }
    entry.provenance = metadata.provenance;
    entry.mediaRights = mediaRights;
    entry.editorialReview = meaningOnly ? {...previous, version: previous.version + 1} :
      {status, version: previous.version + 1, reviewerId: actor.id, reviewedAt: new Date(), checklist, note: body.note ?? previous.note};
    entry.lastModifiedBy = actor.id;
    await entry.save({session});
    await AuditLog.create([{userId: actor.id, actorRole: actor.role, action: AuditAction.ENTRY_UPDATE,
      resourceType: 'DictionaryEntry', resourceId: entry._id, details: {contentReview: true, fields, previousVersion: previous.version,
        version: entry.editorialReview.version, status, unversionedWrite: body.expectedVersion === undefined,
        reviewInvalidated, ...(reviewInvalidated ? {reason: 'CONTENT_CHANGED'} : {})}}], {session});
    return entry;
  });
}
export async function removeCategory(id: string) {
  await mongoose.connection.transaction(async session => {
    await categories(session, [id]);
    if (await DictionaryEntry.exists({categoryId: id}).session(session) || await Category.exists({parentId: id}).session(session)) {
      throw new AppError('Danh mục đang được sử dụng.', 409, 'CATEGORY_IN_USE');
    }
    await Category.deleteOne({_id: id}, {session});
  });
}

export async function writeCategory(body: Record<string, unknown>, id?: string) {
  return mongoose.connection.transaction(async session => {
    const existing = id ? await Category.findById(id).session(session) : null;
    if (id && !existing) throw missing();
    const parentId = body.parentId === undefined ? existing?.parentId : body.parentId;
    const visited = new Set(id ? [id.toLowerCase()] : []);
    let current = parentId ? String(parentId).toLowerCase() : null;
    while (current) {
      if (visited.has(current)) throw new AppError('Danh mục cha không được tạo vòng lặp hoặc là chính danh mục này.', 400, 'CATEGORY_PARENT_CYCLE');
      visited.add(current);
      const parent = await Category.findById(current).session(session);
      if (!parent) throw new AppError('Danh mục cha không tồn tại.', 400, 'CATEGORY_PARENT_NOT_FOUND');
      current = parent.parentId ? String(parent.parentId) : null;
    }
    // Fence ancestor moves and parent deletion against this hierarchy write.
    if (visited.size) await categories(session, [...visited].sort());
    if (id) return Category.findByIdAndUpdate(id, {$set: body}, {returnDocument: 'after', runValidators: true, session});
    const [created] = await Category.create([body], {session});
    return created;
  });
}
