'use strict';

// Only a future release with a reviewed contract may supply this adapter.
const live35Adapter = null;
const ratios = ['auto', '1:1', '4:3', '3:4', '3:2', '2:3', '16:9', '9:16', '21:9', '9:21'];
const text = { type: 'string', minLength: 1, maxLength: 5000 };
const list = maxItems => ({ type: 'array', items: text, maxItems });
const schema = {
  type: 'object', additionalProperties: false, required: ['prompt'],
  properties: {
    prompt: text, references: { ...list(10), uniqueItems: true },
    keep: list(20), edits: list(100), transparent: { type: 'boolean' },
    resolution: { type: 'string', enum: ['1K', '2K'] },
    ratio: { type: 'string', enum: ratios },
    format: { type: 'string', enum: ['png', 'webp', 'jpeg'] },
  },
};

function line(s) {
  if (typeof s !== 'string' || !s.trim() || [...s].length > 5000 ||
      /[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff]/u.test(s))
    throw Error('Use 1 to 5000 valid characters per instruction.');
  return s;
}
function items(a, max) {
  if (!Array.isArray(a) || a.length > max) throw Error('Invalid list. Maximum size ' + max);
  return a.map(line);
}
function publicFile(s) {
  if (!/^https:\/\/(?=.{1,253}\/)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[a-zA-Z]{2,63}\/[A-Za-z0-9_./~-]+$/.test(s)) return false;
  return !/\.(local|localhost|internal|invalid|test|lan|home)$/i.test(s.split('/')[2]) && !s.split('/').includes('..');
}

function prepare(b, mode = 'plan35') {
  if (mode === 'live35') {
    const plan = prepare(b, 'plan35');
    if (!live35Adapter) throw Error('3.5 execution is disabled.');
    return live35Adapter(plan);
  }
  if (!['plan35', 'compare21'].includes(mode)) throw Error('Select plan35 or compare21.');
  if (!b || typeof b !== 'object' || Array.isArray(b) ||
      Object.keys(b).some(k => !Object.hasOwn(schema.properties, k)))
    throw Error('Expected a brief object with known fields only.');
  const { prompt, references = [], keep = [], edits = [], ratio = 'auto',
          resolution = '1K', format = 'png', transparent = false } = b;
  line(prompt);
  items(references, 10); items(keep, 20); items(edits, 100);
  if (new Set(references).size !== references.length) throw Error('Duplicate reference.');
  for (const ref of references) {
    const local = /^[a-z0-9_-][a-z0-9_.-]*\.(png|jpe?g|webp)$/i.test(ref);
    if (!publicFile(ref) && !(mode === 'plan35' && local))
      throw Error('Use a clean HTTPS file URL or a local image name in plan35.');
  }
  if (!['1K','2K'].includes(resolution) || !ratios.includes(ratio) ||
      !['png','webp','jpeg'].includes(format)) throw Error('Invalid planning preset.');
  if (typeof transparent !== 'boolean' || (transparent && format === 'jpeg'))
    throw Error('Use a boolean for transparent and PNG or WebP for alpha.');
  const suffix = keep.length ? '\nPreserve: ' + keep.join(', ') : '';
  const prompts = [prompt, ...edits].map(s => line(s + suffix));
  const out = { mode, submitted: false };
  if (mode === 'compare21') {
    if (edits.length) throw Error('Export one comparison at a time. Remove edits first.');
    const body = { model: 'qwen-image-2.1', prompt: prompts[0], resolution,
      aspect_ratio: ratio, output_format: format, enhance_prompt: false,
      background: transparent ? 'transparent' : 'opaque' };
    if (references.length) body.images = references;
    return { ...out, body };
  }
  const checks = keep.map(k => 'Compare with the previous approved frame: ' + k);
  if (transparent) checks.push('Inspect edges on black and white. Check the alpha channel.');
  if (references.length) checks.push('Check subject order and identity against the reference list.');
  const steps = prompts.map((instruction, i) => ({
    step: i + 1, input: i ? ['step-' + i] : references, instruction,
  }));
  return { ...out, target: 'Qwen-Image-3.5', steps, checks,
    delivery: { resolution, ratio, format, transparent } };
}
module.exports = { prepare, schema };
