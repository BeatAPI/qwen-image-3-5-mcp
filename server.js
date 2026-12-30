#!/usr/bin/env node
'use strict';
const { createInterface } = require('node:readline');
const { prepare, schema } = require('./plan');
const versions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const tools = [
  { name: 'plan35', description: 'Build an offline Qwen-Image-3.5 edit plan. Use filenames or clean HTTPS URLs. No rendering.' },
  { name: 'compare21', description: 'Only on explicit request for 2.1, export a single unsent BeatAPI 2.1 body. No edits or local files.' },
].map(t => ({ ...t, inputSchema: schema, annotations: {
  readOnlyHint: true, openWorldHint: false, destructiveHint: false, idempotentHint: true,
} }));
const { execute } = require('./live');
const string = { type:'string', minLength:1 };
tools.push({
  name:'live21', description:'Paid BeatAPI 2.1 task. Requires operator approval and matching PAY 2.1 <1K|2K> x1 <job>.',
  inputSchema:{ type:'object', additionalProperties:false, required:['brief','job','confirm'],
    properties:{ brief:schema,job:string,confirm:string } },
  annotations:{readOnlyHint:false,openWorldHint:true,destructiveHint:true,idempotentHint:false},
}, {
  name:'resume21', description:'Check one existing BeatAPI 2.1 task by ID. Never creates a task.',
  inputSchema:{type:'object',additionalProperties:false,required:['task_id'],properties:{task_id:string}},
  annotations:{readOnlyHint:true,openWorldHint:true,destructiveHint:false,idempotentHint:true},
});
let state = 'new';
const send = data => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...data }) + '\n');
async function dispatch(line) {
  let m;
  try { m = JSON.parse(line); }
  catch { return send({ id: null, error: { code: -32700, message: 'Parse error' } }); }
  const id = m?.id;
  const error = (code, message) => send({ id: id ?? null, error: { code, message } });
  const ok = result => send({ id, result });
  if (m?.jsonrpc !== '2.0' || typeof m.method !== 'string' ||
      (id !== undefined && typeof id !== 'string' && !Number.isInteger(id)))
    return error(-32600, 'Invalid request');
  if (id === undefined) {
    if (m.method === 'notifications/initialized' && state === 'negotiated') state = 'ready';
    return;
  }
  if (m.method === 'ping') return ok({});
  const p = m.params;
  if (m.method === 'initialize') {
    if (state !== 'new' || typeof p?.protocolVersion !== 'string') return error(-32602, 'Invalid initialization');
    state = 'negotiated';
    return ok({ protocolVersion: versions.includes(p.protocolVersion) ? p.protocolVersion : versions[0],
      capabilities: { tools: {} }, serverInfo: { name: 'qwen-image-3-5-mcp', version: '0.1.0' } });
  }
  if (state !== 'ready') return error(-32002, 'Initialize first');
  if (m.method === 'tools/list') return ok({ tools });
  if (m.method !== 'tools/call') return error(-32601, 'Method not found');
  if (!tools.some(t => t.name === p?.name)) return error(-32602, 'Unknown tool');
  try {
    if (p.name === 'live21' && (!process.env.BEATAPI_APPROVE_JOB ||
        p.arguments?.confirm !== process.env.BEATAPI_APPROVE_JOB))
      throw Error('A matching operator approval is required.');
    const report = ['live21','resume21'].includes(p.name)
      ? await execute(p.name,p.arguments,process.env.BEATAPI_API_KEY)
      : prepare(p.arguments, p.name);
    return ok({ content: [{ type: 'text', text: JSON.stringify(report) }] });
  } catch (e) {
    return ok({ isError: true, content: [{ type: 'text', text: e.message }] });
  }
}
createInterface({ input: process.stdin, crlfDelay: Infinity }).on('line', dispatch);
