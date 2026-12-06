import { administratorTransaction } from '../services/administrator-transaction.service';
import { Request, Response, NextFunction } from 'express';
import { User, UserRole, AccountStatus } from '../models/User.model';
import { AuthSession } from '../models/AuthSession.model';
import { effectiveSessions, revokeSessionChain } from '../services/session-chain.service';
import { DictionaryEntry } from '../models/DictionaryEntry.model';
import { AppError } from '../common/errors/AppError';
import { ErrorCodes } from '../common/errors/errorCodes';
import { Role } from '../models/Role.model';
import { roleForPermissions, authorizationFor, assertCanGrant, builtInPermissions } from '../services/authorization.service';
import {accountStats, contentStats, learningStats} from '../services/dashboard-stats.service';
import {cacheForMinute} from '../services/dashboard-stats-cache.service';
import {reportStats} from '../services/content-reports.service';

/**
 * GET /api/v1/admin/users
 * Get all users with pagination and filtering
 */
export async function getUsers(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const {
      page = 1,
      limit = 20,
      search,
      role,
      status,
      accountType,
      sortBy = 'createdAt',
      order = 'desc',
    } = req.query;

    const query: Record<string, unknown> = {};

    if (search && typeof search === 'string') {
      query.$or = [
        { displayName: { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
        { email: { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
      ];
    }

    if (role) {
      query.role = role;
    }
    if (req.query.customRoleId) query.customRoleId = req.query.customRoleId;

    if (status) {
      query.status = status;
    }

    if (accountType) {
      query.accountType = accountType;
    }

    const skip = (Number(page) - 1) * Number(limit);
    const sortOrder = order === 'desc' ? -1 : 1;

    const [users, total] = await Promise.all([
      User.find(query)
        .select('-passwordHash')
        .sort({ [String(sortBy)]: sortOrder })
        .skip(skip)
        .limit(Number(limit)),
      User.countDocuments(query),
    ]);

    res.status(200).json({
      success: true,
      data: {
        users,
        pagination: {
          page: Number(page),
          limit: Number(limit),
          total,
          pages: Math.ceil(total / Number(limit)),
        },
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/admin/users/:id
 * Get single user by ID
 */
export async function getUserById(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = req.params;

    const user = await User.findById(id).select('-passwordHash');

    if (!user) {
      throw new AppError('User not found', 404, ErrorCodes.NOT_FOUND);
    }

    // Get additional user stats
    const [sessionCount, favoriteCount] = await Promise.all([
      AuthSession.countDocuments({ userId: user._id, expiresAt: { $gt: new Date() } }),
      // If you have a Favorite model:
      // Favorite.countDocuments({ userId: user._id })
      Promise.resolve(0), // Placeholder
    ]);

    res.status(200).json({
      success: true,
      data: {
        user,
        stats: {
          activeSessions: sessionCount,
          favorites: favoriteCount,
        },
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/v1/admin/users/:id
 * Update user (role, status, etc.)
 */
export async function updateUser(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = await administratorTransaction(async session => {
    const { id } = req.params;
    const updates = req.body;
    if (req.user!.id.toString() === id && (updates.role || updates.customRoleId !== undefined)) {
      throw new AppError('Không thể tự thay đổi role của tài khoản đang dùng.',400,ErrorCodes.VALIDATION_ERROR);
    }
    const existing = await User.findById(id).session(session);
    if (!existing) throw new AppError('User not found',404,ErrorCodes.NOT_FOUND);
    assertCanGrant(req.user!.permissions,(await authorizationFor(existing)).permissions);
    if (existing.isGuest && (updates.role || updates.customRoleId)) throw new AppError('Không thể gán quyền quản lý cho tài khoản dùng thử.',400,ErrorCodes.VALIDATION_ERROR);
    if (updates.customRoleId) {
      const custom = await Role.findById(updates.customRoleId).session(session);
      if (!custom) throw new AppError('Role không tồn tại.',400,ErrorCodes.BAD_REQUEST);
      assertCanGrant(req.user!.permissions,custom.permissions);
      updates.role = roleForPermissions(custom.permissions);
    } else if (updates.role || updates.customRoleId === null) {
      assertCanGrant(req.user!.permissions,builtInPermissions[(updates.role || existing.role) as UserRole]);
      updates.customRoleId = null;
    }
    if (req.user!.id.toString() === id &&
        ((updates.role && updates.role !== UserRole.ADMIN) || (updates.status && updates.status !== AccountStatus.ACTIVE))) {
      throw new AppError('Không thể tự hạ quyền hoặc khóa tài khoản quản trị đang dùng.',400,ErrorCodes.VALIDATION_ERROR);
    }

    // Prevent updating sensitive fields
    delete updates.passwordHash;
    delete updates.googleProvider;
    delete updates.facebookProvider;
    delete updates.createdAt;

    // Validate role if being updated
    if (updates.role && !Object.values(UserRole).includes(updates.role)) {
      throw new AppError('Invalid role', 400, ErrorCodes.VALIDATION_ERROR);
    }

    // Validate status if being updated
    if (updates.status && !Object.values(AccountStatus).includes(updates.status)) {
      throw new AppError('Invalid status', 400, ErrorCodes.VALIDATION_ERROR);
    }

    const user = await User.findByIdAndUpdate(
      id,
      updates,
      { new: true, runValidators: true, session }
    ).select('-passwordHash');

    if (!user) {
      throw new AppError('User not found', 404, ErrorCodes.NOT_FOUND);
    }

    if (updates.status && updates.status !== AccountStatus.ACTIVE) await AuthSession.updateMany({userId:user._id}, {$set:{status:'REVOKED',revokedAt:new Date()}}, {session});

      return user;
    });

    res.status(200).json({
      success: true,
      data: user,
      message: 'User updated successfully',
    });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/v1/admin/users/:id
 * Soft delete user account
 */
export async function deleteUser(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = await administratorTransaction(async session => {
    const { id } = req.params;

    const existing = await User.findById(id).session(session);
    if (!existing) throw new AppError('User not found',404,ErrorCodes.NOT_FOUND);
    assertCanGrant(req.user!.permissions,(await authorizationFor(existing)).permissions);

    // Prevent self-deletion
    if (req.user!.id.toString() === id) {
      throw new AppError('Cannot delete your own account', 400, ErrorCodes.VALIDATION_ERROR);
    }

    const user = await User.findByIdAndUpdate(
      id,
      { status: AccountStatus.DELETED },
      { new: true, session }
    ).select('-passwordHash');

    if (!user) {
      throw new AppError('User not found', 404, ErrorCodes.NOT_FOUND);
    }

    // Invalidate all user sessions
    await AuthSession.deleteMany({ userId: user._id }, {session});

      return user;
    });

    res.status(200).json({
      success: true,
      data: user,
      message: 'User account deleted successfully',
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/admin/users/:id/suspend
 * Suspend user account
 */
export async function suspendUser(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = await administratorTransaction(async session => {
    const { id } = req.params;
    const existing = await User.findById(id).session(session);
    if (!existing) throw new AppError('User not found',404,ErrorCodes.NOT_FOUND);
    assertCanGrant(req.user!.permissions,(await authorizationFor(existing)).permissions);
    const { reason } = req.body;

    // Prevent self-suspension
    if (req.user!.id.toString() === id) {
      throw new AppError('Cannot suspend your own account', 400, ErrorCodes.VALIDATION_ERROR);
    }

    const user = await User.findByIdAndUpdate(
      id,
      {
        status: AccountStatus.SUSPENDED,
        suspensionReason: reason,
      },
      { new: true, session }
    ).select('-passwordHash');

    if (!user) {
      throw new AppError('User not found', 404, ErrorCodes.NOT_FOUND);
    }

    // Invalidate all user sessions
    await AuthSession.deleteMany({ userId: user._id }, {session});

      return user;
    });

    res.status(200).json({
      success: true,
      data: user,
      message: 'User account suspended',
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/admin/users/:id/activate
 * Activate suspended user account
 */
export async function activateUser(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = req.params;
    const existing = await User.findById(id);
    if (!existing) throw new AppError('User not found',404,ErrorCodes.NOT_FOUND);
    assertCanGrant(req.user!.permissions,(await authorizationFor(existing)).permissions);

    const user = await User.findByIdAndUpdate(
      id,
      {
        status: AccountStatus.ACTIVE,
        $unset: { suspensionReason: 1 },
      },
      { new: true }
    ).select('-passwordHash');

    if (!user) {
      throw new AppError('User not found', 404, ErrorCodes.NOT_FOUND);
    }

    res.status(200).json({
      success: true,
      data: user,
      message: 'User account activated',
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/admin/stats
 * Get system statistics and analytics
 */
const cachedLearningStats = cacheForMinute(learningStats);
const cachedSessionCount = cacheForMinute(async () => (await effectiveSessions()).length);

export async function getSystemStats(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const now = new Date();
    const granted = req.user!.permissions;
    const accountAccess = granted.includes('admin:access') && granted.includes('users:read');
    const sessionAccess = granted.includes('admin:access') && granted.includes('sessions:read');
    const contentAccess = granted.includes('dictionary:read');
    const unavailableGroups: string[] = [];
    // Optional aggregates must finish before the browser's 15-second request deadline.
    async function optional<T>(group: string, pending: Promise<T>): Promise<T | null> {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        return await Promise.race([pending, new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Stats deadline')), 5000);
        })]);
      } catch {
        unavailableGroups.push(group);
        return null;
      } finally { clearTimeout(timer); }
    }
    const [users, content, activeSessions, reports, learning] = await Promise.all([
      accountAccess ? accountStats(now) : null,
      contentAccess ? contentStats() : null,
      sessionAccess ? optional('sessions', cachedSessionCount()) : 0,
      granted.includes('content:publish') ? optional('reports', reportStats()) : null,
      accountAccess ? optional('learning', cachedLearningStats(now)) : null,
    ]);

    res.status(200).json({
      success: true,
      data: {
        ...(accountAccess ? {users} : {}),
        ...(contentAccess ? {content} : {}),
        ...(sessionAccess ? {sessions: {
          active: activeSessions ?? 0,
        }} : {}),
        timestamp: now.toISOString(),
        ...(reports ? {reports} : {}),
        ...(learning ? {learning} : {}),
        ...(unavailableGroups.length ? {unavailableGroups: unavailableGroups.sort()} : {}),
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/admin/content/pending
 * Get pending content for review
 */
export async function getPendingContent(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { page = 1, limit = 20 } = req.query;
    const skip = (Number(page) - 1) * Number(limit);

    const [items, total] = await Promise.all([
      DictionaryEntry.find({ status: 'DRAFT' })
        .populate('categoryId', 'name slug')
        .populate('createdBy', 'displayName email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(Number(limit)),
      DictionaryEntry.countDocuments({ status: 'DRAFT' }),
    ]);

    res.status(200).json({
      success: true,
      data: {
        items,
        pagination: {
          page: Number(page),
          limit: Number(limit),
          total,
          pages: Math.ceil(total / Number(limit)),
        },
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/admin/sessions
 * Get active sessions with pagination
 */
export async function getActiveSessions(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { page = 1, limit = 20 } = req.query;
    const skip = (Number(page) - 1) * Number(limit);

    const search = String(req.query.search ?? '').trim();
    let effective = await effectiveSessions();
    if (search) {
      const users = await User.find(/^[a-f0-9]{24}$/i.test(search)
        ? {_id: search} : {email: search.toLowerCase()}).select('_id');
      const ids = new Set(users.map(user => String(user._id)));
      effective = effective.filter(row => ids.has(String(row.userId)));
    }
    const total = effective.length;
    const selected = effective.slice(skip, skip + Number(limit));
    await AuthSession.populate(selected, {path: 'userId', select: 'displayName email role'});
    const sessions = selected.map(row => {
      const {tokenHash, userEpoch, chainId, ...safe} = row.toObject();
      void tokenHash; void userEpoch; void chainId;
      return safe;
    });

    res.status(200).json({
      success: true,
      data: {
        sessions,
        pagination: {
          page: Number(page),
          limit: Number(limit),
          total,
          pages: Math.ceil(total / Number(limit)),
        },
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/v1/admin/sessions/:sessionId
 * Terminate a specific session
 */
export async function terminateSession(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { sessionId } = req.params;

    const session = await AuthSession.findById(sessionId);

    if (!session) {
      throw new AppError('Session not found', 404, ErrorCodes.NOT_FOUND);
    }
    await revokeSessionChain(session);

    res.status(200).json({
      success: true,
      message: 'Session terminated successfully',
    });
  } catch (error) {
    next(error);
  }
}
