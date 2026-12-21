#!/usr/bin/env node
// npm run spec:score — the converter against every S case (PLAN.md section 5).
//
// Verdicts per case:
//   CORRECT       exact → the expected UiSelector, no warning;
//                 close → the expected UiSelector with a warning
//   CORRECT-SKIP  unsupported → unsupported
//   DRIFT         exact → the expected UiSelector, but with a warning (safe, 0.5)
//   WRONG         converted where unsupported is expected, a different UiSelector,
//                 a close case without its warning, or an exact one whose findElement is false
//   GAP           unsupported where exact or close is expected
// S = 100 × (CORRECT + CORRECT-SKIP + 0.5 × DRIFT) / cases. Exit 1 on any WRONG
// or GAP: the expected UiSelectors were proven on the device (stage 3).
// It scores the public convert(), as a user calls it: the exact form, else another close one, else the loose one;
// the L cases that a wider form only `loose: true` gives (opts.loose in cases.js) are scored with attempt(), the loose side,
// because convert() gives the exact form for them; the scoring line says how many. findElement is printed with each warning.
const { CASES, K_CASES } = require('./cases');
const { convert, attempt } = require('../../lib/converter');

function verdict(c, res) {
  const converted = res.status === 'exact' || res.status === 'close';
  if (c.expect === 'unsupported') return converted ? 'WRONG' : 'CORRECT-SKIP';
  if (!converted) return 'GAP';
  if (res.locator !== c.uiselector) return 'WRONG';
  if (c.expect === 'close') return res.status === 'close' ? 'CORRECT' : 'WRONG';
  return res.status === 'close' ? 'DRIFT' : res.findElement ? 'CORRECT' : 'WRONG';
}

function score(cases = CASES) {
  const rows = cases.map(c => {
    const res = c.opts?.loose ? attempt(c.xpath, c.opts) : convert(c.xpath);
    return { c, res, verdict: verdict(c, res) };
  });
  const count = v => rows.filter(r => r.verdict === v).length;
  const totals = Object.fromEntries(['CORRECT', 'CORRECT-SKIP', 'DRIFT', 'WRONG', 'GAP'].map(v => [v, count(v)]));
  const s = (100 * (totals.CORRECT + totals['CORRECT-SKIP'] + 0.5 * totals.DRIFT)) / rows.length;
  const byCategory = {};
  for (const r of rows) {
    const cat = r.c.id[0];
    byCategory[cat] = byCategory[cat] || { cases: 0, ok: 0 };
    byCategory[cat].cases++;
    byCategory[cat].ok += r.verdict.startsWith('CORRECT') ? 1 : r.verdict === 'DRIFT' ? 0.5 : 0;
  }
  return { rows, totals, s, byCategory };
}

if (require.main === module) {
  const verbose = process.argv.includes('--verbose');
  const { rows, totals, s, byCategory } = score();
  for (const r of rows) {
    if (!verbose && r.verdict.startsWith('CORRECT')) continue;
    console.log(`${r.verdict.padEnd(12)} ${r.c.id} ${r.c.xpath}`);
    if (r.verdict === 'CORRECT-SKIP') console.log(`             reason: ${r.res.reason.message}`);
    else if (r.verdict !== 'CORRECT' || verbose) {
      console.log(`             expect: ${r.c.expect} ${r.c.uiselector || r.c.reason}`);
      console.log(`             got:    ${r.res.status} ${r.res.locator || r.res.reason.message}${r.res.warnings?.length ? ` ! ${r.res.warnings.join('; ')} (findElement ${r.res.findElement})` : ''}`);
    }
  }
  const cats = Object.entries(byCategory).map(([k, v]) => `${k} ${Math.round((100 * v.ok) / v.cases)}`).join(', ');
  console.log(`\n${Object.entries(totals).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  console.log(`S = ${s.toFixed(1)} (${rows.length} cases); per category: ${cats}`);
  console.log(`${rows.filter(r => r.c.opts?.loose).length} cases are scored on the loose side with attempt(), the rest with convert()`);
  // the K cases (Compose) are scored on their own: their expected UiSelectors were proven on the Compose screen
  const k = score(K_CASES);
  for (const r of k.rows.filter(r => !r.verdict.startsWith('CORRECT'))) {
    console.log(`${r.verdict.padEnd(12)} ${r.c.id} ${r.c.xpath}`);
    console.log(`             expect: ${r.c.expect} ${r.c.uiselector}`);
    console.log(`             got:    ${r.res.status} ${r.res.locator || r.res.reason.message}${r.res.warnings?.length ? ` ! ${r.res.warnings.join('; ')} (findElement ${r.res.findElement})` : ''}`);
  }
  console.log(`K = ${k.s.toFixed(1)} (${k.rows.length} Compose cases)`);
  const bad = totals.WRONG + totals.GAP + k.totals.WRONG + k.totals.GAP;
  if (bad) {
    console.error(`\n✗ ${totals.WRONG + k.totals.WRONG} WRONG, ${totals.GAP + k.totals.GAP} GAP`);
    process.exit(1);
  }
  console.log('✅ 0 WRONG, 0 GAP');
}

module.exports = { score, verdict };
