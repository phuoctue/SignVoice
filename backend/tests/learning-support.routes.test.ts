import {beforeEach,expect,it,vi} from 'vitest';
import express from 'express';
import {afterEach} from 'vitest';
import request from 'supertest';
vi.mock('../src/common/middlewares/auth.middleware',()=>({requireAuth:(req:any,res:any,next:any)=>{if(!req.headers['x-test-user'])return res.status(401).json({success:false});req.user={id:'0123456789abcdef01234567'};next();}}));
vi.mock('../src/common/middlewares/guest-trial.middleware',()=>({requireActiveTrial:(_req:any,_res:any,next:any)=>next()}));
vi.mock('../src/models/DictionaryEntry.model',async importOriginal=>({...await importOriginal<typeof import('../src/models/DictionaryEntry.model')>(),DictionaryEntry:{findOne:vi.fn(),find:vi.fn()}}));
vi.mock('../src/models/Category.model',async importOriginal=>({...await importOriginal<typeof import('../src/models/Category.model')>(),Category:{findOne:vi.fn()}}));
vi.mock('../src/services/learning-ai-text',()=>({generateLearningText:vi.fn()}));
vi.mock('../src/services/learning-tutor-dictionary',()=>({lookupTutorDictionary:vi.fn()}));
import router from '../src/routes/learning-support.routes';
import {DictionaryEntry} from '../src/models/DictionaryEntry.model';
import {Category} from '../src/models/Category.model';
import {lookupTutorDictionary} from '../src/services/learning-tutor-dictionary';
import {generateLearningText} from '../src/services/learning-ai-text';
import {resetSupportState} from '../src/services/learning-support.service';
const app=express();app.use(express.json());app.use('/api/v1/learning',router);
app.use((err:any,_req:any,res:any,_next:any)=>res.status(err.statusCode||500).json({success:false}));
const base='/api/v1/learning/support';
beforeEach(()=>{vi.clearAllMocks();resetSupportState();});
afterEach(()=>vi.unstubAllEnvs());
it('requires auth for coach and tutor',async()=>{
 expect((await request(app).post(base+'/coach').send({word:'Chào',reasons:[]})).status).toBe(401);
 expect((await request(app).post(base+'/entries/0123456789abcdef01234567/tutor').send({suggested:'usage'})).status).toBe(401);
});
it('strictly rejects raw landmarks, invalid enums and long questions',async()=>{
 for(const body of [{word:'Chào',reasons:[],landmarks:[1]},{word:'Chào',reasons:['invented']}])expect((await request(app).post(base+'/coach').set('x-test-user','u').send(body)).status).toBe(400);
 expect((await request(app).post(base+'/entries/0123456789abcdef01234567/tutor').set('x-test-user','u').send({question:'x'.repeat(201)})).status).toBe(400);
});
it('returns deterministic coach response and no-store',async()=>{
 const res=await request(app).post(base+'/coach').set('x-test-user','u').send({word:'Chào',reasons:['LOW_FPS']});
 expect(res.status).toBe(200);expect(res.headers['cache-control']).toBe('no-store');expect(res.body.data.source).toBe('rules');
});
it('builds tutor context from published dictionary and active topic only',async()=>{
 vi.mocked(DictionaryEntry.findOne).mockReturnValue({select:()=>({lean:async()=>({_id:'0123456789abcdef01234567',word:'Chào',definition:'Lời chào khi gặp nhau.',categoryId:'topic',usageExample:'Em chào cô.'})})} as any);
 vi.mocked(DictionaryEntry.find).mockReturnValue({sort:()=>({limit:()=>({select:()=>({lean:async()=>[{word:'Tạm biệt',definition:'Lời chào khi chia tay.'},{word:'Cảm ơn',definition:'Bày tỏ lòng biết ơn.'}]})})})} as any);
 vi.mocked(Category.findOne).mockReturnValue({select:()=>({lean:async()=>({name:'Giao tiếp'})})} as any);
 const res=await request(app).post(base+'/entries/0123456789abcdef01234567/tutor').set('x-test-user','u').send({suggested:'example'});
 expect(res.status).toBe(200);expect(res.body.data.text).toBe('Em chào cô.');
 const comparison=await request(app).post(base+'/entries/0123456789abcdef01234567/tutor').set('x-test-user','u').send({suggested:'difference'});expect(comparison.body.data.text).toContain('Lời chào khi chia tay');expect(comparison.body.data.text).toContain('Bày tỏ lòng biết ơn');expect(DictionaryEntry.findOne).toHaveBeenCalledWith({_id:'0123456789abcdef01234567',status:'PUBLISHED'});
});
it('wires cross-lesson dictionary lookup into tutor answers with an honest AI source',async()=>{
 vi.stubEnv('SIGNVOICE_LM_STUDIO_URL','http://fixture.invalid');
 vi.mocked(DictionaryEntry.findOne).mockReturnValue({select:()=>({lean:async()=>({_id:'0123456789abcdef01234567',word:'Bạn khỏe không',definition:'Lời hỏi thăm sức khỏe.',categoryId:'topic'})})} as any);
 vi.mocked(Category.findOne).mockReturnValue({select:()=>({lean:async()=>({name:'Giao tiếp'})})} as any);
 vi.mocked(lookupTutorDictionary).mockResolvedValue([{id:'hello',word:'Xin chào',definition:'Lời chào khi gặp nhau.',example:'Em chào cô.',topic:'Chào hỏi'}]);
 vi.mocked(generateLearningText).mockResolvedValue('Xin chào là lời chào khi gặp nhau. Ví dụ: Em chào cô. Có trong chủ đề Chào hỏi.');
 const res=await request(app).post(base+'/entries/0123456789abcdef01234567/tutor').set('x-test-user','u').send({question:'xin chào'});
 expect(res.status).toBe(200);expect(res.body.data.source).toBe('ai');expect(res.body.data.text).toContain('lời chào');
 expect(lookupTutorDictionary).toHaveBeenCalledWith('xin chào');
});
it('limits requests per user',async()=>{
 let limited=false;for(let i=0;i<32;i++){const res=await request(app).post(base+'/coach').set('x-test-user','u').send({word:'Chào',reasons:[]});if(res.status===429)limited=true;}
 expect(limited).toBe(true);
});
