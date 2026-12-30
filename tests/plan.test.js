const test = require('node:test');
const assert = require('node:assert/strict');
const { prepare } = require('../plan');

test('ordered steps and review checks', () => {
  const p = prepare({prompt:'Cup', references:['cup.jpg'], edits:['Blue lid'], keep:['logo'], transparent:true});
  assert.equal(p.submitted, false);
  assert.equal(p.body, undefined);
  assert.deepEqual(p.steps[1], {step:2, input:['step-1'], instruction:'Blue lid\nPreserve: logo'});
  assert.match(p.checks[1], /alpha/);
  assert.equal(prepare({prompt:'🍵'.repeat(5000), edits:Array(100).fill('a')}).steps.length, 101);
});
test('explicit comparison only', () => {
  const references = ['https://example.com/a.png'];
  assert.deepEqual(prepare({prompt:'Cup', references}, 'compare21'), {
    submitted:false, mode:'compare21', body:{model:'qwen-image-2.1', prompt:'Cup', images:references,
      resolution:'1K', aspect_ratio:'auto', output_format:'png', background:'opaque', enhance_prompt:false}
  });
  assert.equal(prepare({prompt:'Cup'}, 'compare21').body.images, undefined);
});
test('reject bad plans, bad URLs and disabled routes', () => {
  for (const b of [{prompt:' '},{prompt:'a'.repeat(5001)}, {prompt:'a'.repeat(5000),keep:['x']},
    {resolution:'4K'}, {transparent:1}, {transparent:true,format:'jpeg'}, {ratio:'square'}, {keep:null},
    {model:'unknown'}, {edits:Array(101).fill('x')}, {references:['x.png','x.png']},
    {references:Array.from({length:11}, (_,i) => i+'.jpg')}])
    assert.throws(() => prepare({prompt:'Cup',...b}));
  for (const mode of ['live35','compare',null]) assert.throws(() => prepare({prompt:'Cup'},mode));
  for (const r of ['x.png','http://example.com/a','https://localhost/a','https://127.0.0.1/a',
                   'https://name@example.com/a','https://example.com/a?b=c'])
    assert.throws(() => prepare({prompt:'Cup',references:[r]},'compare21'));
  assert.throws(() => prepare({prompt:'Cup',edits:['next']}, 'compare21'));
});
