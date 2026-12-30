const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execute } = require('../live');
test('payment gate, duplicate lock and unknown outcome', async t => {
  const root = fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'brief-'));
  process.env.BEATAPI_STATE_DIR=root;
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const stub=t.mock.method(require('node:https'),'request',()=>{throw Error();});
  const key=require('node:crypto').randomBytes(16).toString('hex');
  const args={brief:{prompt:'Cup'},job:'sample-01',confirm:'PAY 2.1 1K x1 sample-01'};
  await assert.rejects(execute('live21',{...args,confirm:''},key));
  await assert.rejects(execute('live21',{...args,brief:{prompt:'Cup',resolution:'2K'}},key));
  await assert.rejects(execute('live35',args,key));
  await assert.rejects(execute('live21',args,''));
  assert.equal(stub.mock.callCount(),0);
  for(let i=0;i<2;i++) assert.equal((await execute('live21',args,key)).status,'unknown');
  assert.equal(stub.mock.callCount(),1);
});
