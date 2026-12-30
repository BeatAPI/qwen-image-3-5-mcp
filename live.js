'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const https = require('node:https');
const { prepare } = require('./plan');
const model = 'qwen-image-2.1';
const validId = id => typeof id === 'string' && /^task_[A-Za-z0-9_-]{1,180}$/.test(id);
const sha = data => crypto.createHash('sha256').update(data).digest('hex');
const sleep = seconds => new Promise(resolve => setTimeout(resolve, seconds * 1000));

function request(method, route, key, raw, idem) {
  return new Promise((resolve, reject) => {
    const headers = { Authorization: 'Bearer ' + key };
    if (raw) Object.assign(headers, { 'Content-Type':'application/json',
      'Content-Length':Buffer.byteLength(raw), 'Idempotency-Key':idem });
    const stop = () => reject(Error('Request incomplete.'));
    const req = https.request({ hostname:'api.beatapi.io', path:route, method, headers,
      agent:false, signal:AbortSignal.timeout(12000) }, res => {
      res.on('error', stop);
      if (res.statusCode !== (method === 'POST' ? 201 : 200)) {
        res.destroy();
        return stop();
      }
      let bytes = 0;
      const parts = [];
      res.on('data', buf => {
        bytes += buf.length;
        if (bytes > 1048576) { res.destroy(); stop(); }
        else parts.push(buf);
      });
      res.on('end', () => {
        try { resolve(JSON.parse(Buffer.concat(parts).toString('utf8')).data); }
        catch { stop(); }
      });
    });
    req.on('error', stop);
    req.end(raw);
  });
}

function identity(data, key, expected) {
  if (!validId(data?.id) || data.id.includes(key) || data.model !== model ||
      (expected && data.id !== expected)) throw Error('Unexpected task identity.');
  return data.id;
}

async function poll(task, key, data) {
  const result = { model, task_id: task };
  let count = 0, wait = 15;
  try {
    for (;;) {
      if (!data) {
        data = await request('GET', '/v1/tasks/' + task, key);
        count++;
      }
      identity(data, key, task);
      const status = data.status;
      if (status === 'failed') return { ...result, status };
      if (status === 'succeeded') {
        const url = data.output.media[0].url;
        const parsed = new URL(url);
        if (typeof url !== 'string' || parsed.protocol !== 'https:' ||
            parsed.username || parsed.password || url.includes(key)) throw Error();
        return { ...result, status, url };
      }
      const delay = data.poll_after_seconds ?? 5;
      if (!['queued','processing'].includes(status) || !Number.isInteger(delay) || delay < 1) throw Error();
      if (count >= 3 || delay > wait) return { ...result, status, poll_after_seconds:delay };
      await sleep(delay);
      wait -= delay;
      data = null;
    }
  } catch {
    return { ...result, status:'check_required' };
  }
}

function save(file, data) {
  const fd = fs.openSync(file, 'wx', 0o600);
  try { fs.writeFileSync(fd, JSON.stringify(data)); fs.fsyncSync(fd); }
  finally { fs.closeSync(fd); }
}

async function execute(mode, args, key) {
  if (!['live21','resume21'].includes(mode)) throw Error('Only explicit 2.1 execution is enabled.');
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw Error('Invalid arguments.');
  if (typeof key !== 'string' || !/^[!-~]{8,512}$/.test(key)) throw Error('Configure a service credential.');
  if (mode === 'resume21') {
    if (Object.keys(args).length !== 1 || !validId(args.task_id) || args.task_id.includes(key))
      throw Error('Resume takes only a 2.1 task ID.');
    return poll(args.task_id, key);
  }
  if (Object.keys(args).some(k => !['brief','job','confirm'].includes(k))) throw Error('Unexpected field.');
  const {brief, job, confirm} = args;
  const body = prepare(brief, 'compare21').body;
  if (typeof job !== 'string' || !/^[a-z0-9][a-z0-9_-]{7,63}$/.test(job))
    throw Error('Use a stable 8 to 64 character job name.');
  if (confirm !== 'PAY 2.1 ' + body.resolution + ' x1 ' + job)
    throw Error('Explicit payment confirmation required for this job and resolution.');
  const raw = JSON.stringify(body, Object.keys(body).sort());
  if (job.includes(key) || raw.includes(key)) throw Error('Remove the credential from input.');
  const root = process.env.BEATAPI_STATE_DIR;
  if (!root || !path.isAbsolute(root)) throw Error('Configure a private persistent BEATAPI_STATE_DIR.');
  const digest = sha(raw), idem = 'beatapi-image21-' + job;
  const dir = path.join(root,sha(idem));
  const unknown = { status:'unknown',job,action:'Reconcile in dashboard. Do not resubmit.' };
  try {
    fs.mkdirSync(root,{ recursive:true,mode:0o700 });
    const stat = fs.lstatSync(root);
    if (stat.isSymbolicLink() || (stat.mode & 0o077)) throw Error();
    try { fs.mkdirSync(dir,{mode:0o700}); }
    catch (e) {
      if (e.code !== 'EEXIST') throw e;
      try {
        const read = name => JSON.parse(fs.readFileSync(path.join(dir,name),'utf8'));
        if (read('claim.json').digest !== digest) return {status:'conflict',job};
        return {status:'recorded',job,task_id:identity(read('task.json'),key)};
      } catch { return unknown; }
    }
    save(path.join(dir,'claim.json'), { digest, idempotency:idem });
  } catch { throw Error('State is unavailable. Check the journal before proceeding.'); }
  let task, data;
  try {
    data = await request('POST','/v1/images/tasks',key,raw,idem);
    task = identity(data,key);
  } catch { return unknown; }
  try { save(path.join(dir,'task.json'),{id:task,model}); }
  catch { return { status:'check_required',task_id:task,job }; }
  return { ...await poll(task,key,data), job };
}
module.exports = { execute };
