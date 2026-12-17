import {Router} from 'express';
import {createHash} from 'node:crypto';
import {getAppearance} from '../services/appearance.service';

const router = Router();
router.get('/', async (req, res, next) => {
  try {
    const body = JSON.stringify({success: true, data: await getAppearance()});
    const etag = `"${createHash('sha256').update(body).digest('hex')}"`;
    res.set({'Cache-Control': 'public, max-age=60, stale-while-revalidate=60', ETag: etag});
    if (req.fresh) {res.status(304).end(); return;}
    res.type('json').send(body);
  } catch (error) {next(error);}
});
export default router;
