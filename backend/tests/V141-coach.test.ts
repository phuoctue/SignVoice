import {expect,it,vi,afterEach} from 'vitest';
import {coachTips,coachAdvice,measurementSchema,resetSupportState} from '../src/services/learning-support.service';
afterEach(()=>{resetSupportState();vi.unstubAllEnvs();});
it('V141 validates additive bounded component measurements and never accepts landmarks',()=>{
 expect(measurementSchema.safeParse({word:'Chào',reasons:[],components:{handShape:.4,speedRatio:.7},adviceVariant:1}).success).toBe(true);
 for(const components of [{handShape:NaN},{tempo:2},{speedRatio:0},{landmarks:[1]}])expect(measurementSchema.safeParse({word:'Chào',reasons:[],components}).success).toBe(false);
});
it('V141 component advice is diverse, rotates per owner/sign and uses only measured numbers',async()=>{
 vi.stubEnv('SIGNVOICE_LM_STUDIO_URL','');vi.stubEnv('SIGNVOICE_CF_ACCOUNT_ID','');
 const inputs=[{handShape:.2},{handShape:.7},{pathShape:.2},{pathShape:.7},{tempo:.2,speedRatio:1/1.4},{tempo:.2,speedRatio:2},{start:.2},{end:.2},{missingHand:'left' as const},{heightOffset:.5},{sizeOffset:.5},{visibility:.4},{lighting:.2}];
 expect(new Set(inputs.map(components=>coachTips({word:'Chào',reasons:[],components})[0])).size).toBe(inputs.length);
 const m={word:'Chào',reasons:[],components:{handShape:.2}};
 const a=await coachAdvice('v141',m),b=await coachAdvice('v141',m),c=await coachAdvice('v141',m);
 expect(a.text).not.toBe(b.text);expect(a.text).toBe(c.text);expect(a.text).not.toMatch(/\d/);
 expect(coachTips({word:'Chào',reasons:[],components:{tempo:.2,speedRatio:1/1.4}})[0]).toContain('40 phần trăm');
 expect(coachTips({word:'Chào',reasons:[],components:{handShape:.6},previousComponents:{handShape:.4}}).join(' ')).toContain('20 điểm');
});
