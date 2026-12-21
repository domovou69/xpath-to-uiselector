// The playground must give what convert() gives: run the built bundle and
// playground.js in a vm and compare on every S case (audit/spec/cases.js).
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { build, OUT } = require('./build');
const { CASES } = require('../audit/spec/cases');
const { convert } = require('../xpath-to-uiselector');

build();
const ctx = vm.createContext({});
for (const f of ['converter.js', 'playground.js']) vm.runInContext(fs.readFileSync(path.join(OUT, f), 'utf8'), ctx, { filename: f });
const { convert: browser } = ctx.XpathToUiSelector;
const { convertLines } = ctx.Playground;
const plain = v => JSON.parse(JSON.stringify(v));

let skipped = 0;
for (const c of CASES) {
  const want = convert(c.xpath, c.opts);
  assert.deepStrictEqual(plain(browser(c.xpath, c.opts)), plain(want), `${c.id}: bundle differs`);
  if (/[\r\n]/.test(c.xpath)) { skipped++; continue; } // the page takes one XPath per line, so it cannot hold a line break
  const [row] = plain(convertLines(c.xpath, browser, c.opts));
  assert.strictEqual(row.kind, want.status, `${c.id}: kind`);
  assert.strictEqual(row.locator, want.locator ?? null, `${c.id}: locator`);
  assert.strictEqual(row.findElement, want.findElement ?? null, `${c.id}: findElement`);
  assert.strictEqual(row.reason, want.reason?.message ?? null, `${c.id}: reason`);
  assert.strictEqual(row.hint, want.hint || null, `${c.id}: hint`);
  assert.deepStrictEqual(row.warnings, want.warnings || [], `${c.id}: warnings`);
}
// several lines: one entry each, blank lines dropped
const rows = convertLines('\n//a\r\n\n  //b  \n', browser);
assert.deepStrictEqual(plain(rows.map(r => r.xpath)), ['//a', '//b']);
// the page's examples show the kind on their label
for (const e of ctx.Playground.EXAMPLES) {
  for (const r of convertLines(e.text, browser)) assert.strictEqual(r.kind, e.label, `example ${e.label}: ${r.xpath}`);
}
// plan page: PLAN.md parses, every stage and backlog item is on the page, bad input throws
const { parsePlan, renderPlan } = require('./plan');
const md = fs.readFileSync(path.join(__dirname, '..', 'PLAN.md'), 'utf8');
const plan = parsePlan(md);
const page = fs.readFileSync(path.join(OUT, 'plan.html'), 'utf8');
assert(plan.stages.length >= 7 && plan.backlog.length >= 1);
assert(!/<!--[A-Z]+-->/.test(page), 'plan.html has an unfilled placeholder');
assert.strictEqual((page.match(/<details /g) || []).length, plan.stages.length + plan.backlog.length);
for (const s of plan.stages) assert(page.includes(`<span class="num">${s.n}</span>`), `stage ${s.n} missing`);
const tpl = '<!--PROGRESS--><!--PCT--><!--STAGES--><!--BACKLOG-->';
assert.throws(() => parsePlan(md.replace('| 0 | Scaffold and carry-over | done |', '| 0 | Scaffold and carry-over | finished |')), /unknown status/);
assert.throws(() => parsePlan(md.replace('| Status |', '| State |')), /no "status" column/);
assert.throws(() => parsePlan(md.replace('[done] npm publish', 'npm publish')), /backlog item 1/);
assert(renderPlan({ stages: [{ n: '0', title: '<b>x</b>', status: 'done', result: 'a `c` [l](docs/x.md)', estimate: '1' }], backlog: [] }, tpl)
  .includes('&lt;b&gt;x&lt;/b&gt;'), 'titles are escaped');
assert(renderPlan({ stages: [{ n: '0', title: 't', status: 'done', result: '[l](docs/x.md)', estimate: '1' }], backlog: [] }, tpl)
  .includes('https://github.com/domovou69/xpath-to-uiselector/blob/main/docs/x.md'));
// the bundle carries the whole core and nothing of Node
const src = fs.readFileSync(path.join(OUT, 'converter.js'), 'utf8');
assert(!/require\(['"](?:fs|path|os|child_process)['"]\)/.test(src));
fs.rmSync(OUT, { recursive: true, force: true });
console.log(`plan page: ${plan.stages.length} stages, ${plan.backlog.length} backlog items\nplayground: ${CASES.length} S cases match convert() (${skipped} with a line break checked on the bundle only)`);
