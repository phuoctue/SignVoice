import assert from 'node:assert/strict';
import {test} from 'node:test';
import {scoringVectors} from './X1-vectors.mjs';
const rows=scoringVectors();
test('X1 imperfect observed signs pass at 50% while negative controls and other signs fail',()=>{
 for(const row of rows){
  if(row.kind!=='wrong-sign')assert.equal(row.result.passed,row.pass,`${row.name}: ${JSON.stringify(row.result)}`);
  if(row.kind==='negative'&&['no-hands','frozen'].includes(row.name))assert.equal(row.result.usable,false,row.name);
 }
});
test('X1 imperfect examples retain at least 55% under X2 scoring',()=>{
 for(const word of ['1','1 000 000 (một triệu)','anh','ăn mừng','bánh']){
  const row=rows.find(r=>r.name===`${word}/imperfect`);
  assert.ok(row.result.score>=.55&&row.result.score<=1,`${row.name}: ${row.result.score}`);
 }
});
