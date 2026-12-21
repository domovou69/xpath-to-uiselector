// Refreshes the converter's answers in key.json after a converter change, keeping input.json and the sample as they are.
// (Re-running build-input.js would draw a new sample when audit/spec/cases.js has changed.)
//   node audit/llm/refresh-key.js
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { attempt } = require('../../lib/converter');

function convert(xpath) {
  const r = attempt(xpath);
  if (r.status === 'exact' || r.status === 'close') return { outcome: r.status, uiselector: r.locator, ...(r.warnings.length ? { warning: r.warnings.join('; ') } : {}) };
  return { outcome: 'unsupported', reason: r.reason.message };
}

const wordOf = o => (o === 'skip' ? 'unsupported' : o);
const file = path.join(__dirname, 'key.json');
const key = JSON.parse(fs.readFileSync(file, 'utf8'));
let changed = 0;
for (const [id, k] of Object.entries(key)) {
  const now = convert(k.xpath), was = { ...k.converter, outcome: wordOf(k.converter.outcome) }; // key.json was recorded with `skip`
  if (JSON.stringify(now) === JSON.stringify(was)) continue;
  console.log(`${id} ${k.group}:${k.ref} ${k.converter.outcome} → ${now.outcome}${now.uiselector !== k.converter.uiselector ? ' (UiSelector changed)' : ''}`);
  k.converter = now;
  changed++;
}
fs.writeFileSync(file, JSON.stringify(key, null, 1) + '\n');
console.log(`${changed} of ${Object.keys(key).length} converter answers changed`);
