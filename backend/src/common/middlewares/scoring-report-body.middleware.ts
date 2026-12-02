import express, {Request, Response, NextFunction} from 'express';
import {AppError} from '../errors/AppError';

const json = express.json({limit: '4kb'});
/** Run before the general camera upload parser, which intentionally allows large bodies. */
export function scoringReportBody(req: Request, res: Response, next: NextFunction) {
  if (['POST', 'PATCH'].includes(req.method) && !req.is('application/json')) {
    return next(new AppError('Báo cáo cần dữ liệu JSON.', 400, 'INVALID_SCORING_REPORT'));
  }
  json(req, res, error => {
    if (!error) return next();
    const oversized = error.type === 'entity.too.large';
    return next(new AppError(oversized ? 'Báo cáo quá lớn.' : 'Dữ liệu báo cáo chưa hợp lệ.',
      oversized ? 413 : 400, oversized ? 'REPORT_TOO_LARGE' : 'INVALID_SCORING_REPORT'));
  });
}
