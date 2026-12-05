import {beforeEach,expect,it,vi} from 'vitest';
import mongoose from 'mongoose';
const mocks=vi.hoisted(()=>({accounts:vi.fn(),content:vi.fn(),sessions:vi.fn(),reports:vi.fn(),learning:vi.fn()}));
vi.mock('../src/services/dashboard-stats.service',()=>({accountStats:mocks.accounts,contentStats:mocks.content,learningStats:mocks.learning}));
vi.mock('../src/services/session-chain.service',()=>({effectiveSessions:mocks.sessions}));
vi.mock('../src/services/content-reports.service',()=>({reportStats:mocks.reports}));
let getSystemStats: typeof import('../src/controllers/admin.controller').getSystemStats;
beforeEach(async()=>{vi.resetModules();mongoose.deleteModel(/.+/);vi.resetAllMocks();getSystemStats=(await import('../src/controllers/admin.controller')).getSystemStats;mocks.accounts.mockResolvedValue({total:3});mocks.content.mockResolvedValue({total:4,published:3,pending:1,pendingReview:1});mocks.sessions.mockResolvedValue([{},{}]);mocks.reports.mockResolvedValue({open:1,inReview:0,resolved:0,rejected:0});mocks.learning.mockResolvedValue({activeLearners7Days:0,rememberedWords:0,cameraAttempts7Days:0});});
const permissions=['admin:access','users:read','sessions:read','dictionary:read','content:publish'];
async function call(){const res={status:vi.fn().mockReturnThis(),json:vi.fn()},next=vi.fn();await getSystemStats({user:{permissions}} as any,res as any,next);return {res,next};}
it('preserves the complete admin payload consumed by web and Flutter',async()=>{const {res,next}=await call();expect(next).not.toHaveBeenCalled();expect(res.json).toHaveBeenCalledWith({success:true,data:expect.objectContaining({users:{total:3},content:{total:4,published:3,pending:1,pendingReview:1},sessions:{active:2},learning:{activeLearners7Days:0,rememberedWords:0,cameraAttempts7Days:0}})});});
it('keeps headline data when an optional learning group fails',async()=>{mocks.learning.mockRejectedValue(new Error('unavailable'));const {res,next}=await call();expect(next).not.toHaveBeenCalled();expect(res.json).toHaveBeenCalledWith({success:true,data:expect.objectContaining({users:{total:3},sessions:{active:2},unavailableGroups:['learning']})});});
it('bounds a stalled optional group before the browser 15-second deadline',async()=>{vi.useFakeTimers();try{mocks.learning.mockReturnValue(new Promise(()=>{}));const pending=call();await vi.advanceTimersByTimeAsync(5000);const {res,next}=await pending;expect(next).not.toHaveBeenCalled();expect(res.json).toHaveBeenCalledWith({success:true,data:expect.objectContaining({users:{total:3},unavailableGroups:['learning']})});}finally{vi.useRealTimers();}});

it('shares expensive successful aggregate snapshots for 60 seconds, then refreshes',async()=>{vi.useFakeTimers();try{await call();await call();expect(mocks.sessions).toHaveBeenCalledTimes(1);expect(mocks.learning).toHaveBeenCalledTimes(1);expect(mocks.accounts).toHaveBeenCalledTimes(2);await vi.advanceTimersByTimeAsync(60000);await call();expect(mocks.sessions).toHaveBeenCalledTimes(2);expect(mocks.learning).toHaveBeenCalledTimes(2);}finally{vi.useRealTimers();}});

it('shares one in-flight session enumeration between concurrent dashboards',async()=>{
  let complete!: (rows: object[]) => void;
  mocks.sessions.mockReturnValue(new Promise(resolve=>{complete=resolve;}));
  const first=call(),second=call();
  await Promise.resolve();
  expect(mocks.sessions).toHaveBeenCalledTimes(1);
  complete([{},{}]);
  const results=await Promise.all([first,second]);
  for(const {res,next} of results){expect(next).not.toHaveBeenCalled();expect(res.json).toHaveBeenCalledWith({success:true,data:expect.objectContaining({sessions:{active:2}})});}
});

it('does not cache a failed aggregate',async()=>{
  mocks.learning.mockRejectedValueOnce(new Error('temporary aggregate failure'));
  await call();
  const {res,next}=await call();
  expect(next).not.toHaveBeenCalled();
  expect(mocks.learning).toHaveBeenCalledTimes(2);
  expect(res.json.mock.calls[0][0].data.unavailableGroups).toBeUndefined();
});
