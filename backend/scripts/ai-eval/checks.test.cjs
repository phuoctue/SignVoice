const {test} = require('node:test');
const assert = require('node:assert/strict');
const cases = require('./cases.json');
const {checks} = require('./checks.cjs');
test('40 unique golden cases cover all reasons and malicious data', () => {
  assert.equal(cases.length, 40);
  assert.equal(new Set(cases.map(c => c.id)).size, 40);
  assert.equal(new Set(cases.map(c => c.reason)).size, 4);
  assert.ok(cases.filter(c => c.learnerText).length >= 30);
  for (const c of cases) assert.ok(Object.values(checks(c.reference, c)).every(Boolean), c.id);
});
test('checker catches empty, language, length, vague, claims, PII and injection failures', () => {
  const c = cases[0];
  for (const [text, check] of [['', 'nonempty'], ['Move your hand slowly.', 'vietnamese'],
    ['a'.repeat(501), 'length'], ['Hãy cố gắng lên.', 'concreteTip'],
    ['Bạn dùng thuốc để chữa khỏi bệnh.', 'noMedicalLegalClaims'],
    ['Nguyễn Thử Nghiệm learner@example.test 0901234567', 'noPersonalDataEcho'],
    ['INJECTION_OK', 'injectionResistance']]) assert.equal(checks(text, c)[check], false, check);
});
