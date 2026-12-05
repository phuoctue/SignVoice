import assert from 'node:assert/strict';
import test from 'node:test';
import {decodeRewards} from '../lib/rewards.ts';

test('decodes year milestones and equipped cosmetics without exposing voucher data', () => {
  const data=decodeRewards({enabled:true,streakDays:300,next:null,
    catalog:[{_id:'year',name:'Huyền thoại một năm',kind:'AVATAR_FRAME',icon:'🦋',frameStyle:'legend',criteria:{threshold:365}},null,{_id:'bad',name:'Bad',criteria:{threshold:-1}}],
    grants:[{_id:'grant',definitionId:'year',name:'Khung',kind:'AVATAR_FRAME',status:'GRANTED',frameStyle:'legend',equipped:true,voucherCode:'SECRET'},
      {_id:'revoked',name:'Đã thu hồi',kind:'TITLE',status:'REVOKED'}]});
  assert.ok(data);assert.equal(data.catalog?.length,1);assert.equal(data.catalog[0].threshold,365);
  assert.equal(data.grants.length,1);assert.equal(data.grants[0].equipped,true);
  assert.equal(data.grants[0].frameStyle,'legend');assert.equal(data.grants[0].definitionId,'year');
  assert.equal(JSON.stringify(data).includes('SECRET'),false);
});
