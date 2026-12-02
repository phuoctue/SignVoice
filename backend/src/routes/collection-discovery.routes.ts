import {Router} from 'express';
import {rateLimit} from 'express-rate-limit';
import {AppError} from '../common/errors/AppError';
import {discoveryQuery,publicCollectionDiscovery} from '../services/collection-discovery.service';

const router=Router();
router.get('/',rateLimit({windowMs:60000,limit:60}),(req,res,next)=>{
  res.setHeader('Cache-Control','no-store');
  const input=discoveryQuery.safeParse(req.query);
  if(!input.success)return next(new AppError('Kiểm tra lại bộ lọc khám phá.',400,'INVALID_COLLECTION_INPUT'));
  void publicCollectionDiscovery(input.data).then(data=>res.json({success:true,data})).catch(next);
});
export default router;
