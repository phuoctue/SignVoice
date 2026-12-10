import assert from 'node:assert/strict';
import {test} from 'node:test';
import {decodeAdminStats,decodeAdminAuth,buildDashboardStatCards} from './(app)/app/quan-tri/quan-tri-data.ts';

test('F7 normalizes absent optional stats and exposes partial failures while retaining four cards',()=>{
 const stats=decodeAdminStats({users:{total:3},content:{total:4,published:3,pending:1},sessions:{active:2},learning:null,reports:null,unavailableGroups:['learning','reports']});
 assert.equal(stats.usersTotal,3);assert.equal(stats.contentPublished,3);
 assert.deepEqual(stats.learning,{activeLearners7Days:0,rememberedWords:0,cameraAttempts7Days:0});
 assert.deepEqual(stats.unavailableGroups,['learning','reports']);
 assert.equal(buildDashboardStatCards(decodeAdminAuth({role:'ADMIN'}),stats).length,4);
 assert.equal(decodeAdminStats({}).sessionsActive,0);
});

import {createAppSession} from '../lib/app-session.ts';
const capturedComplete = {"users":{"total":3,"active":3,"guest":0,"staff":1,"admin":1,"newThisMonth":3,"newThisWeek":3},"content":{"total":4,"published":3,"pending":1,"pendingReview":1},"sessions":{"active":6},"timestamp":"2026-12-05T20:02:21.977Z","reports":{"open":1,"inReview":0,"resolved":0,"rejected":0},"learning":{"activeLearners7Days":1,"rememberedWords":1,"cameraAttempts7Days":1}};
const capturedPartial = {"users":{"total":3,"active":3,"guest":0,"staff":1,"admin":1,"newThisMonth":3,"newThisWeek":3},"content":{"total":4,"published":3,"pending":1,"pendingReview":1},"sessions":{"active":6},"timestamp":"2026-12-05T20:02:16.913Z","reports":{"open":1,"inReview":0,"resolved":0,"rejected":0},"unavailableGroups":["learning"]};
test('F7 captured complete and partial HTTP payloads pass the F5 session client',async()=>{
 for(const payload of [capturedComplete,capturedPartial]){
  const session=createAppSession(()=>assert.fail(),async(input)=>Response.json({success:true,data:String(input).endsWith('/refresh')?{accessToken:'fixture'}:String(input).endsWith('/me')?{id:'a'.repeat(24),displayName:'F7 QA',isGuest:false,role:'ADMIN'}:payload}));
  try{assert.equal((await session.restore(true)).status,'ready');const stats=await session.request('/api/v1/admin/stats',decodeAdminStats);assert.equal(stats.contentTotal,4);assert.equal(stats.sessionsActive,6);assert.equal(buildDashboardStatCards(decodeAdminAuth({role:'ADMIN'}),stats).length,4);}finally{session.close();}
 }
});
test('F7 stalled transport expires before decoding any stats payload',{timeout:10000},async(t)=>{
 t.mock.timers.enable({apis:['setTimeout','Date']});let decoded=false;
 const session=createAppSession(()=>assert.fail(),async(input,init)=>{
  if(String(input).endsWith('/refresh'))return Response.json({success:true,data:{accessToken:'fixture'}});
  if(String(input).endsWith('/me'))return Response.json({success:true,data:{id:'a'.repeat(24),displayName:'F7 QA',isGuest:false}});
  return new Promise<Response>((_resolve,reject)=>init?.signal?.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true}));
 });
 try{await session.restore(true);const pending=session.request('/api/v1/admin/stats',value=>{decoded=true;return decodeAdminStats(value)});const rejected=assert.rejects(pending,{name:'AbortError'});t.mock.timers.tick(15000);await rejected;assert.equal(decoded,false);}finally{session.close();}
});

const capturedRenderNumbers = {"users":{"total":49,"active":27,"guest":23,"staff":4,"admin":5,"newThisMonth":25,"newThisWeek":25},"content":{"total":3434,"published":3428,"pending":1,"pendingReview":0},"sessions":{"active":104},"reports":{"open":0,"inReview":0,"resolved":6,"rejected":7},"learning":{"activeLearners7Days":7,"rememberedWords":2,"cameraAttempts7Days":19}};
test('F7 observed Render payload decodes without dropping admin cards',()=>{const stats=decodeAdminStats(capturedRenderNumbers);assert.equal(stats.usersTotal,49);assert.equal(stats.contentTotal,3434);assert.equal(stats.sessionsActive,104);assert.equal(buildDashboardStatCards(decodeAdminAuth({role:'ADMIN'}),stats).length,4);});
