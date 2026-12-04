import assert from 'node:assert/strict';
import {test} from 'node:test';
import {assistantHref,decodeAssistant,assistantSummary} from '../lib/learning-assistant.ts';

test('assistant validates data and constructs only local direct destinations',() => {
  const id='0123456789abcdef01234567';
  const action={kind:'practice',label:'Luyện lại “Chào”',detail:'Xem mẫu.',topicId:id,entryId:id,page:2};
  assert.equal(assistantHref(action),`/app/tu-dien/dang-hoc?topic=${id}&word=${id}&page=2&step=camera`);
  const valid={actions:[action,{kind:'goal',label:'Mục tiêu',detail:'Còn 3 từ.'},{kind:'explore',label:'Khám phá',detail:'Chọn chủ đề.'}],weekly:{text:'Tuần này đã học 3 từ. Hãy ôn đều.',source:'rules'},generatedAt:'2026-12-04T00:00:00Z'};
  assert.ok(decodeAssistant(valid));
  assert.equal(decodeAssistant({...valid,actions:[{...action,topicId:'https://evil.invalid'},...valid.actions.slice(1)]}),undefined);
  assert.equal(decodeAssistant({...valid,weekly:{text:'x',source:'unknown'}}),undefined);
  assert.equal(decodeAssistant({...valid,actions:[{...action,kind:'remote'},...valid.actions.slice(1)]}),undefined);
});


test('assistant summary stays concise and uses only reported numbers', () => {
  assert.deepEqual(assistantSummary('Tuần này đã học 8/35 từ. Có 3 từ đến hạn ôn; hãy ôn đều.'), {
    text: 'Tuần này đã học 8/35 từ.', stats: ['8/35 từ', '3 từ đến hạn'],
  });
  assert.deepEqual(assistantSummary('Bạn học đều. Hãy tiếp tục.'), {text:'Bạn học đều.',stats:[]});
  assert.deepEqual(assistantSummary('Tuần này đã học 8/35 từ, tăng 5 từ so với tuần trước. Có 3 từ đến hạn ôn.'), {text:'Tuần này đã học 8/35 từ.',stats:['8/35 từ','tăng 5 từ','3 từ đến hạn']});
  assert.equal(assistantSummary('Đã học 8/35 từ. Tuần này tăng 5 từ.').text, 'Đã học 8/35 từ.');
  assert.equal(assistantSummary('Đã học 12/60 phút.').stats[0], '12/60 phút');
});
