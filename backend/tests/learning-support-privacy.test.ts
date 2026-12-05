import {afterEach,expect,it,vi} from 'vitest';
import type {Request,Response} from 'express';
vi.mock('../src/config/env',()=>({env:{LOG_LEVEL:'debug'}}));
import {requestLogger} from '../src/common/middlewares/requestLogger';
afterEach(()=>vi.restoreAllMocks());
it('redacts coach/tutor bodies and queries even with debug logging enabled',()=>{
 const log=vi.spyOn(console,'log').mockImplementation(()=>{});
 for(const path of ['/api/v1/learning/support/coach','/api/v1/learning/support/entries/0123456789abcdef01234567/tutor']){
 const req={path,method:'POST',id:'fixture',ip:'127.0.0.1',get:()=>'',body:{question:'PRIVATE QUESTION TEXT',word:'PRIVATE WORD'},query:{question:'PRIVATE QUERY'}} as unknown as Request;
 const res={on:vi.fn()} as unknown as Response;const next=vi.fn();requestLogger(req,res,next);expect(next).toHaveBeenCalled();
 }
 const serialized=JSON.stringify(log.mock.calls);expect(serialized).not.toContain('PRIVATE QUESTION');expect(serialized).not.toContain('PRIVATE QUERY');expect(serialized).not.toContain('PRIVATE WORD');expect(serialized).toContain('Private content redacted');
});
