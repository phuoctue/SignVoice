import { writeContent } from '../services/content-management.service';
import { Request, Response, NextFunction } from 'express';
import * as dictionaryService from '../services/dictionary.service';
import { AppError } from '../common/errors/AppError';
import { ErrorCodes } from '../common/errors/errorCodes';
import {addInlineThumbnails} from '../services/sign-media-preview.service';

function publishedEntries(req: Request, res: Response, entries: dictionaryService.DictionaryDocument[]) {
  const permissions = req.user?.permissions ?? [];
  const staff = permissions.includes('dictionary:read') &&
    (permissions.includes('staff:access') || permissions.includes('admin:access'));
  res.vary('Authorization');
  if (staff) res.set('Cache-Control', 'no-store');
  return addInlineThumbnails(entries.map(entry => staff ? entry.toJSON() : dictionaryService.publicDictionaryEntry(entry)));
}

const forwardingHeaders = ['X-Forwarded-For', 'Forwarded', 'X-Real-IP', 'CF-Connecting-IP', 'True-Client-IP'];

function isDirectPrefetch(req: Request): boolean {
  const peer = req.socket.remoteAddress ?? '';
  // Public ingress may connect from loopback too. Count forwarded requests as ordinary reads.
  return req.get('X-SignVoice-Prefetch') === '1' &&
    (peer === '::1' || /^(?:::ffff:)?127\./.test(peer)) &&
    !forwardingHeaders.some(header => req.get(header) !== undefined);
}

/**
 * Get published dictionary entries
 * GET /api/v1/dictionary
 */
export async function getEntries(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { categoryId, search, difficulty, limit, skip, sort } = req.query;
    
    const result = await dictionaryService.getPublishedEntries({
      categoryId: categoryId as string,
      search: search as string,
      difficulty: difficulty as string,
      sort: sort as 'word_asc' | 'word_desc' | undefined,
      limit: limit ? parseInt(limit as string) : undefined,
      skip: skip ? parseInt(skip as string) : undefined,
    });
    
    res.status(200).json({
      success: true,
      data: await publishedEntries(req, res, result.entries),
      pagination: {
        total: result.total,
        limit: limit ? parseInt(limit as string) : 20,
        skip: skip ? parseInt(skip as string) : 0,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Get dictionary entry by ID
 * GET /api/v1/dictionary/:id
 */
export async function getEntryById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params;
    const entry = await dictionaryService.getEntryById(id, req.user?.id, !isDirectPrefetch(req));
    
    res.status(200).json({
      success: true,
      data: (await publishedEntries(req, res, [entry]))[0],
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Get popular entries
 * GET /api/v1/dictionary/popular
 */
export async function getPopularEntries(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { limit } = req.query;
    const entries = await dictionaryService.getPopularEntries(
      limit ? parseInt(limit as string) : undefined
    );
    
    res.status(200).json({
      success: true,
      data: await addInlineThumbnails(entries.map(dictionaryService.publicDictionaryEntry)),
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Create draft entry (STAFF/ADMIN only)
 * POST /api/v1/dictionary
 */
export async function createEntry(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required', 401, ErrorCodes.AUTH_REQUIRED);
    }
    
    const entry = await writeContent(req.user!, {...req.body, status: 'DRAFT'});
    res.status(201).json({
      success: true,
      data: entry,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Update draft entry (STAFF/ADMIN only)
 * PATCH /api/v1/dictionary/:id
 */
export async function updateEntry(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required', 401, ErrorCodes.AUTH_REQUIRED);
    }
    
    const { id } = req.params;
    const entry = await writeContent(req.user!, req.body, id);
    res.status(200).json({
      success: true,
      data: entry,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Publish entry (ADMIN only)
 * POST /api/v1/dictionary/:id/publish
 */
export async function publishEntry(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params;
    const entry = await writeContent(req.user!, {status:'PUBLISHED'}, id);
    
    res.status(200).json({
      success: true,
      data: entry,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Archive entry (ADMIN only)
 * POST /api/v1/dictionary/:id/archive
 */
export async function archiveEntry(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params;
    const entry = await writeContent(req.user!, {status:'ARCHIVED'}, id);
    
    res.status(200).json({
      success: true,
      data: entry,
    });
  } catch (error) {
    next(error);
  }
}
