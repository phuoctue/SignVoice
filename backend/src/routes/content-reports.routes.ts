import {Router} from 'express';
import {rateLimit} from 'express-rate-limit';
import {requireAuth} from '../common/middlewares/auth.middleware';
import {createReport, createReportSchema, reportInput} from '../services/content-reports.service';
const router=Router();
router.use(requireAuth);
router.post('/',rateLimit({windowMs:60000,limit:20,keyGenerator:req=>String(req.user!.id),standardHeaders:true,legacyHeaders:false}),
  (req,res,next)=> {
    void createReport(req.user!.id,reportInput(createReportSchema,req.body)).then(result=>
      res.status(result.duplicate?200:201).json({success:true,data:result})).catch(next);
  });
export default router;
