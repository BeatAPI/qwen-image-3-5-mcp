const test = require('node:test');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
test('stdio negotiation, notifications, discovery, calls and errors', () => {
  const rpc = (id,method,params) => JSON.stringify({jsonrpc:'2.0',id,method,params});
  const call = (id,name,args) => rpc(id,'tools/call',{name,arguments:args});
  const input = ['{',rpc(0,'tools/list'),rpc(1,'initialize',{protocolVersion:'2025-06-18'}),
    rpc(undefined,'notifications/initialized'),rpc(2,'tools/list'),call(3,'plan35',{prompt:'cup'}),
    call(4,'compare21',{prompt:'cup'}),call(5,'live35',{}),call(6,'plan35',{prompt:''}),
    rpc(7,'ping'),rpc(8,'unknown')].join('\n')+'\n';
  const child = spawnSync(process.execPath,['server.js'],{input,encoding:'utf8',timeout:5000});
  assert.equal(child.status,0);
  const r = child.stdout.trim().split('\n').map(JSON.parse);
  assert.equal(r.length,10);
  assert.equal(r[0].error.code,-32700);
  assert.equal(r[1].error.code,-32002);
  assert.equal(r[2].result.protocolVersion,'2025-06-18');
  assert.deepEqual(r[3].result.tools.map(t=>t.name),['plan35','compare21','live21','resume21']);
  assert.equal(JSON.parse(r[4].result.content[0].text).submitted,false);
  assert.equal(JSON.parse(r[5].result.content[0].text).body.model,'qwen-image-2.1');
  assert.equal(r[6].error.code,-32602);
  assert.equal(r[7].result.isError,true);
  assert.deepEqual(r[8].result,{});
  assert.equal(r[9].error.code,-32601);
});
