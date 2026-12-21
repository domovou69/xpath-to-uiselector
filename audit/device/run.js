#!/usr/bin/env node
// The oracle (PLAN.md section 5), S mode: every case of audit/spec/cases.js on every screen of
// audit/device/screens.js. For each case and screen, findElements with the XPath and with the case's
// UiSelector; the two element lists are compared by attribute fingerprint (wd.js FINGERPRINT) and order.
//
// Outcome per case and screen:
//   EQUAL          same elements in the same order (also when both are empty: see `n`)
//   ORDER_DIFFERS  same elements, different order
//   SET_DIFFERS    different elements
//   XPATH_ONLY     the case is a skip (no UiSelector): only the XPath ran; a skip case may carry a
//                  `probe`, the naive UiSelector the converter must not emit, compared the same way
//   UISEL_ERROR    the UiSelector lookup failed
//   XPATH_ERROR    the XPath lookup failed
//
// The run ends with the deferred conversions (docs/known-issues.md) and fails (exit 1) when the probe of a skip
// case agrees with the XPath and no decision on it is recorded ("New capability", audit/capabilities.js).
//
// Needs the emulator (AOSP_API_36, headless), LocatorLab installed and `npm run appium`. Results are
// written after every case to audit/device/results/s-run.json; --resume skips the case/screen pairs
// already there. audit/device/results/s-summary.md is rewritten at the end (or with --summary only).
// --out api37 writes s-run-api37.json and s-summary-api37.md instead (another device or Android version).
//
// --mutants: the mutants of every exact and close case (audit/device/mutants.js) on every screen. A mutant is killed
// on a screen where its element list differs from the list of the case's own UiSelector (for an exact case the S run
// checks that this is the XPath's list; for a close case, and on a screen with a documented difference such as
// DEPTH, it is the list the converter accepts). A failed lookup is no result and runs again with --resume. A killed mutant is not run on the later screens. Results: s-mutants.json (with --out,
// s-mutants-<out>.json), saved after every case; --resume runs only what is missing or whose UiSelector changed. The
// S summary gets a mutant column and section; `npm run spec:check` fails when a case has mutants with no run.
//   node audit/device/run.js [--resume] [--only A01,E01] [--screens attrs,tree] [--summary] [--out api37] [--mutants]
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { Session, UI, PKG, launch, requirePower, device, stack } = require('./wd');
const { SCREENS: S_SCREENS, COMPOSE } = require('./screens');
const { CASES: S_CASES, K_CASES } = require('../spec/cases');
const { composeForms } = require('./compose-forms');
const { newCapabilities, possibleText, newText } = require('../capabilities');
const { MUTANTS, caseMutants, DECISIONS, screenHash, mutantState: stateOn, failed } = require('./mutants');

const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const SUFFIX = opt('--out') ? `-${opt('--out')}` : '';
// --compose: the K cases on the Compose screen only (k-run.json, k-summary.md); otherwise the S cases on the S screens
const K = args.includes('--compose');
const SCREENS = K ? [COMPOSE] : S_SCREENS;
const CASES = K ? [...K_CASES, ...composeForms()] : S_CASES;
const OUT = path.join(__dirname, 'results', `${K ? 'k' : 's'}-run${SUFFIX}.json`);
const SUMMARY = path.join(__dirname, 'results', `${K ? 'k' : 's'}-summary${SUFFIX}.md`);
const MUT_OUT = path.join(__dirname, 'results', `${K ? 'k' : 's'}-mutants${SUFFIX}.json`);
const U = 'new UiSelector()';

// Deferred conversions and new capabilities go to the end of the output; a new capability fails the run.
function decide(runs) {
  if (K) return; // the K cases have no skip cases: no probes, no new capabilities
  const found = newCapabilities(runs, CASES, SCREENS.map(s => s.name));
  console.log(`\n${possibleText()}`);
  if (found.length) { console.error(`\n${newText(found)}`); process.exitCode = 1; }
}

// naive UiSelectors for skip cases: what a converter would emit without the rule that skips them; an exact
// case may have one too (the wrong form a rule replaced)
const PROBES = {
  A08: `${U}.text("")`,
  A09: `${U}.resourceId("")`,
  A15: `${U}.className("com.example.app.Outer$Inner")`,
  A18: `${U}.text("OK")`,
  B16: `${U}.index(2)`,
  C08: `${U}.textMatches("(?s).*")`,
  C10: `${U}.className("android.widget.SeekBar").text("50.0")`,
  C11: `${U}.text("50.0")`,
  C12: `${U}.textMatches("(?s).*Total.*")`,
  C13: `${U}.text("Total")`,
  C14: `${U}.text("Total")`,
  E04: `${U}.className("android.widget.Button").instance(1)`,
  // without the outer instance(0), findElements runs its instance(i) loop on the container (SRV-35)
  E09: `${U}.className("android.widget.ListView").childSelector(${U}.className("android.widget.TextView").instance(0))`,
  // the form an exact-candidate rule would emit for n ≥ 2: it counts within each container (SEL-14)
  E10: `${U}.className("android.widget.ListView").instance(0).childSelector(${U}.className("android.widget.TextView").instance(4))`,
  E11: `${U}.resourceId("com.example.app:id/second").instance(0).childSelector(${U}.className("android.widget.TextView").instance(2))`,
  E15: `${U}.className("android.widget.ListView").instance(1).childSelector(${U}.className("android.widget.TextView"))`,
  E07: `${U}.text("Add").instance(0)`,
  F02: `${U}.className("android.widget.ListView").childSelector(${U}.className("android.widget.TextView"))`,
  G12: `${U}.text("bell\u0007")`,
  H03: `${U}.textMatches("(?d)(?s:.*)(?:a*)(?s:.*)")`,
  H07: `${U}.textMatches("(?i)ok")`,
  H08: `${U}.textMatches("(?i)OK")`,
  P03: `${U}.className("android.widget.Toast").text("Saved")`,
  P04: U,
  V08: `${U}.text("1")`,
  // exact cases: the form before the stage 4b fix, without (?-s:…)
  H11: `${U}.textMatches("(?d)(?s:.*)(?:Line 1.Line 2)(?s:.*)")`,
};

// LocatorLab cannot set a node's package (the framework overwrites it), so @package cases run with
// the app's own package in place of com.example.app, in the XPath and the UiSelector alike
const SUBST = {
  A07: t => t.replaceAll('com.example.app', PKG),
  C07: t => t.replace('com.example', 'io.github').replace(String.raw`com\.example`, String.raw`io\.github`),
};
const prepare = c => SUBST[c.id] ? { ...c, xpath: SUBST[c.id](c.xpath), uiselector: SUBST[c.id](c.uiselector), substituted: true } : c;

async function lookup(s, using, value) {
  const r = await s.findAll(using, value);
  if (r.error) return { ms: r.ms, error: r.error };
  const fp = [];
  for (const id of r.ids) fp.push(await s.fingerprint(id));
  return { ms: r.ms, n: fp.length, fp };
}

function compare(x, u) {
  if (x.error) return 'XPATH_ERROR';
  if (u.error) return 'UISEL_ERROR';
  if (JSON.stringify(x.fp) === JSON.stringify(u.fp)) return 'EQUAL';
  if (JSON.stringify([...x.fp].sort()) === JSON.stringify([...u.fp].sort())) return 'ORDER_DIFFERS';
  return 'SET_DIFFERS';
}

async function runCase(s, c) {
  c = prepare(c);
  const xpath = await lookup(s, 'xpath', c.xpath);
  if (!c.uiselector) {
    const row = { outcome: xpath.error ? 'XPATH_ERROR' : 'XPATH_ONLY', xpath };
    if (PROBES[c.id]) { const ui = await lookup(s, UI, PROBES[c.id]); row.probe = { uiselector: PROBES[c.id], ui, outcome: compare(xpath, ui) }; }
    return row;
  }
  const ui = await lookup(s, UI, c.uiselector);
  const row = { outcome: compare(xpath, ui), xpath, ui, ...(c.substituted ? { substituted: { xpath: c.xpath, uiselector: c.uiselector } } : {}) };
  if (PROBES[c.id]) { const p = await lookup(s, UI, PROBES[c.id]); row.probe = { uiselector: PROBES[c.id], ui: p, outcome: compare(xpath, p) }; }
  return row;
}

// ---------------------------------------------------------------------------
// Mutants (--mutants)
// ---------------------------------------------------------------------------

// findElements with fingerprints; an element id the screen has shown already keeps its fingerprint
async function cachedLookup(s, cache, using, value) {
  const r = await s.findAll(using, value);
  if (r.error) return { ms: r.ms, error: r.error };
  const fp = [];
  for (const id of r.ids) { if (!cache.has(id)) cache.set(id, await s.fingerprint(id)); fp.push(cache.get(id)); }
  return { ms: r.ms, n: fp.length, fp };
}

const mutantState = (doc, m) => stateOn(doc, m, SCREENS);

// the screen that kills the most mutants first; the slow deep chain last
const MUTANT_ORDER = ['traps', 'attrs', 'nest', 'tree', 'windows', 'deep', 'compose'];

async function runMutants(s, cases, screens, host) {
  const doc = fs.existsSync(MUT_OUT) && args.includes('--resume') ? JSON.parse(fs.readFileSync(MUT_OUT, 'utf8')) : { mutants: {} };
  Object.assign(doc, { date: new Date().toISOString().slice(0, 10), host, device: device(), stack: stack(s), settings: await s.settings(),
    screens: Object.fromEntries(SCREENS.map(sc => [sc.name, screenHash(sc)])) });
  const save = () => fs.writeFileSync(MUT_OUT, JSON.stringify(doc, null, 1) + '\n');
  const all = cases.flatMap(c => caseMutants(c).map(m => ({ ...m, c })));
  // a record made with another UiSelector is dropped, and so is a screen result from another version of the screen
  for (const m of all) {
    const r = doc.mutants[m.key];
    if (r && r.ui !== m.ui) delete doc.mutants[m.key];
    else if (r) for (const [sc, x] of Object.entries(r.screens)) if (x.hash !== doc.screens[sc]) delete r.screens[sc];
  }
  const t0 = Date.now();
  let done = 0;
  console.log(`mutants: ${all.length} of ${cases.filter(c => caseMutants(c).length).length} cases`);
  const order = [...screens].sort((a, b) => MUTANT_ORDER.indexOf(a.name) - MUTANT_ORDER.indexOf(b.name));
  for (const sc of order) {
    const todo = all.filter(m => { const st = mutantState(doc, m).state, x = doc.mutants[m.key]?.screens[sc.name]; return (st === 'not run' || st === 'survived') && (!x || failed(x)); });
    if (!todo.length) continue;
    await launch(sc);
    const cache = new Map();
    console.log(`screen ${sc.name}: ${todo.length} mutants`);
    for (const id of [...new Set(todo.map(m => m.case))]) {
      const c = prepare(todo.find(m => m.case === id).c);
      const own = await cachedLookup(s, cache, UI, c.uiselector);
      const x = await cachedLookup(s, cache, 'xpath', c.xpath);
      for (const m of todo.filter(t => t.case === id)) {
        const u = await cachedLookup(s, cache, UI, c.substituted ? SUBST[id](m.ui) : m.ui);
        const outcome = own.error ? 'OWN_ERROR' : compare(own, u);
        const r = doc.mutants[m.key] ||= { case: id, kind: m.kind, ui: m.ui, ...(m.same.length ? { same: m.same } : {}), screens: {} };
        const cnt = l => (l.error ? 'err' : l.n);
        r.screens[sc.name] = { hash: doc.screens[sc.name], outcome, x: cnt(x), own: cnt(own), u: cnt(u), ...(u.error ? { error: u.error.slice(0, 160) } : {}) };
        if (++done % 50 === 0) console.log(`  ${done} lookups, ${Math.round((Date.now() - t0) / 60000)} min`);
      }
      save();
    }
  }
  save();
  const st = all.map(m => mutantState(doc, m).state);
  console.log(`mutants done in ${Math.round((Date.now() - t0) / 60000)} min: killed ${st.filter(x => x === 'killed').length}, survived ${st.filter(x => x === 'survived').length}, invalid ${st.filter(x => x === 'invalid').length}, not run ${st.filter(x => x === 'not run').length} → ${path.relative(process.cwd(), MUT_OUT)}`);
}

const caseMutantsAll = doc => CASES.flatMap(c => caseMutants(c).map(m => ({ ...m, ...mutantState(doc, m) })));

// the mutant part of the summary: a cell per case and a section, or nothing when no mutant run exists
function mutantSummary() {
  const doc = fs.existsSync(MUT_OUT) ? JSON.parse(fs.readFileSync(MUT_OUT, 'utf8')) : null;
  if (!doc) return { cell: () => null, lines: [] };
  // a mutant whose regex the device rejects is left out, like one the parser rejects (mutants.js caseMutants)
  const per = new Map(CASES.map(c => [c.id, caseMutants(c).map(m => ({ ...m, ...mutantState(doc, m), decision: DECISIONS[m.key] })).filter(m => m.state !== 'invalid')]));
  const score = ms => {
    const eq = ms.filter(m => m.state === 'survived' && m.decision?.equivalent).length;
    const killed = ms.filter(m => m.state === 'killed').length;
    return { n: ms.length, killed, eq, live: ms.length - eq, run: ms.filter(m => m.state !== 'not run').length };
  };
  const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(1)} %` : '—');
  const cell = id => {
    const ms = per.get(id);
    if (!ms.length) return 'none apply';
    const sc = score(ms);
    return `${sc.killed}/${sc.live}${sc.eq ? ` +${sc.eq} eq.` : ''}${sc.run < sc.n ? ` (${sc.n - sc.run} not run)` : ''}`;
  };
  const all = [...per.values()].flat();
  const L = ['## Mutants', '',
    `Generated from \`${path.basename(MUT_OUT)}\` (${doc.date}; stack: appium ${doc.stack.appium}, driver ${doc.stack.uiautomator2Driver}, server ${doc.stack.uiautomator2Server}). Can the`,
    'screens tell a wrong conversion from the right one? A mutant is a wrong UiSelector made from a case\'s own',
    '([mutants.js](../mutants.js): the R fuzz kinds and kinds for constructs of the S cases). It is killed when its element',
    'list differs from the list of the case\'s own UiSelector on some screen: for an exact case the S run checks that this',
    'is the XPath\'s list; for a close case, and on a screen with a documented difference (DEPTH, TOAST), it is the one the',
    'converter accepts. A mutant whose regex the device rejects is left out. A survivor',
    'is a mutant no screen element tells apart; each is either killed by a trap element in `screens.js` or recorded',
    'as equivalent (it selects the same elements on any screen a real app can show) or deferred, with the reason.',
    'Score = killed / (mutants − equivalent). The column "Mutants" above reads `killed/scored`.', '',
    '| Group | Cases | Mutants | Killed | Equivalent | Deferred | Score |', '| --- | --- | --- | --- | --- | --- | --- |'];
  const groups = [...new Set(CASES.filter(c => per.get(c.id).length).map(c => c.id[0]))];
  for (const g of [...groups, 'all']) {
    const ms = all.filter(m => g === 'all' || m.case[0] === g), sc = score(ms);
    L.push(`| ${g} | ${new Set(ms.map(m => m.case)).size} | ${sc.n} | ${sc.killed} | ${sc.eq} | ${ms.filter(m => m.state === 'survived' && m.decision?.deferred).length} | ${pct(sc.killed, sc.live)} |`);
  }
  L.push('', '| Kind | Mutants | Killed | Survived |', '| --- | --- | --- | --- |');
  for (const [kind] of MUTANTS) {
    const ms = all.filter(m => m.kind === kind);
    if (ms.length) L.push(`| ${kind} | ${ms.length} | ${ms.filter(m => m.state === 'killed').length} | ${ms.filter(m => m.state === 'survived').length} |`);
  }
  const surv = all.filter(m => m.state === 'survived');
  L.push('', `Survivors: ${surv.length}${surv.length ? '' : '.'}`);
  if (surv.length) {
    L.push('', '| Case | Kind | Mutant | Decision |', '| --- | --- | --- | --- |');
    const d = m => (m.decision?.equivalent ? `equivalent: ${m.decision.equivalent}` : m.decision?.deferred ? `deferred: ${m.decision.deferred}` : '**undecided**');
    for (const m of surv) L.push(`| ${m.case} | ${m.kind} | \`${m.ui.replace(/\|/g, '\\|').replace(/\n/g, '\\n')}\` | ${d(m)} |`);
  }
  const invalid = caseMutantsAll(doc).filter(m => m.state === 'invalid');
  if (invalid.length) L.push('', `Left out, the device rejects the regex: ${invalid.map(m => `${m.case} ${m.kind}`).join(', ')}.`);
  const notRun = all.filter(m => m.state === 'not run');
  if (notRun.length) L.push('', `Not run: ${notRun.length} (${[...new Set(notRun.map(m => m.case))].join(', ')}).`);
  return { cell, lines: [...L, ''] };
}

// a known, documented difference behind SET_DIFFERS, or null:
//   DEPTH  every XPath element is also found by the UiSelector, in the same order; the extra ones lie
//          below the 70-level limit of the page source (SRV-12), which UiSelector does not have
//   TOAST  the only XPath-only element is the toast (no attributes), which only the page source has (SRV-13)
function known(r) {
  if (r.outcome !== 'SET_DIFFERS' || !r.ui) return null;
  const x = r.xpath.fp, u = r.ui.fp;
  const xOnly = x.filter(f => !u.includes(f)), uOnly = u.filter(f => !x.includes(f));
  if (!xOnly.length && JSON.stringify(u.filter(f => x.includes(f))) === JSON.stringify(x) && r.screen === 'deep') return 'DEPTH';
  if (!uOnly.length && xOnly.length && xOnly.every(f => f === '||||')) return 'TOAST';
  return null;
}

// verdict of a case over all screens
function verdict(c, runs) {
  const rs = SCREENS.map(sc => runs[`${c.id}|${sc.name}`]).filter(Boolean);
  if (!rs.length) return 'not run';
  if (c.expect === 'unsupported') {
    const outs = rs.map(r => r.outcome === 'XPATH_ERROR' ? 'error' : `${r.xpath.n}`);
    const probe = rs.filter(r => r.probe).map(r => r.probe.outcome);
    return `xpath ${outs.join('/')}${probe.length ? `; probe ${[...new Set(probe)].join(', ')}` : ''}`;
  }
  const bad = rs.map(r => r.outcome !== 'EQUAL' && !known(r) ? `${r.screen}: ${r.outcome}` : null).filter(Boolean);
  const kn = [...new Set(rs.map(known).filter(Boolean))];
  if (bad.length) return `DIFFERS (${bad.join('; ')})`;
  if (c.empty) return rs.every(r => r.xpath.n === 0 && r.ui.n === 0) ? 'CONFIRMED (empty by design)' : 'DIFFERS (expected nothing on both sides)';
  const v = rs.some(r => r.xpath.n > 0) ? 'CONFIRMED' : 'VACUOUS (no match on any screen)';
  return kn.length ? `${v}, except ${kn.join(', ')}` : v;
}

function summary(doc) {
  const by = {};
  const mut = mutantSummary();
  const lines = [`# ${K ? 'K (Compose)' : 'S'} run on the emulator`, '', `Generated by \`audit/device/run.js\` from \`${path.basename(OUT)}\` (${doc.date}). Stack: appium ${doc.stack.appium},`,
    `uiautomator2 driver ${doc.stack.uiautomator2Driver}, server ${doc.stack.uiautomator2Server}; ${doc.device.avd}, Android ${doc.device.android} (API ${doc.device.sdk}).`,
    '', `Columns per screen (${SCREENS.map(s => s.name).join(', ')}): XPath count / UiSelector count (for a skip case the`,
    'probe\'s count), then the outcome when it is not EQUAL.',
    ...(K ? ['The K cases run on the Compose screen only (ComposeActivity.kt); "empty by design" = both sides find nothing.']
      : ['DEPTH: the UiSelector also finds elements below the 70-level page source limit (SRV-12). TOAST: the XPath also finds',
        'the toast (SRV-13). A07 and C07 run with LocatorLab\'s package in place of com.example.app.']), '',
    `| Case | Expect | ${SCREENS.map(s => s.name).join(' | ')} | Verdict |${mut.lines.length ? ' Mutants |' : ''}`,
    `| --- | --- | ${SCREENS.map(() => '---').join(' | ')} | --- |${mut.lines.length ? ' --- |' : ''}`];
  for (const c of CASES) {
    const cells = SCREENS.map(sc => {
      const r = doc.runs[`${c.id}|${sc.name}`];
      if (!r) return '';
      const cnt = l => l.error ? 'err' : l.n;
      const ui = r.ui || r.probe?.ui;
      return `${cnt(r.xpath)}${ui ? `/${cnt(ui)}` : ''}${r.outcome === 'EQUAL' || r.outcome === 'XPATH_ONLY' ? '' : ' ' + (known(r) || r.outcome)}${r.probe && r.probe.outcome !== 'EQUAL' ? ' probe ' + r.probe.outcome : ''}`;
    });
    const v = verdict(c, doc.runs);
    { const k = v.split(/[ ,]/)[0]; by[k] = (by[k] || 0) + 1; }
    lines.push(`| ${c.id} | ${c.expect} | ${cells.join(' | ')} | ${v} |${mut.lines.length ? ` ${c.expect === 'unsupported' ? '' : mut.cell(c.id)} |` : ''}`);
  }
  if (mut.lines.length) lines.push('', ...mut.lines);
  lines.splice(lines.findIndex(l => l.startsWith('| Case')), 0, `Verdicts: ${Object.entries(by).map(([k, v]) => `${k} ${v}`).join(', ')}.`, '');
  return lines.join('\n').replace(/\n+$/, '') + '\n';
}

(async () => {
  const doc = fs.existsSync(OUT) && (args.includes('--resume') || args.includes('--summary')) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : null;
  if (args.includes('--summary')) { fs.writeFileSync(SUMMARY, summary(doc)); console.log(SUMMARY); decide(doc.runs); return; }
  const host = requirePower();
  const only = opt('--only')?.split(',');
  const screens = SCREENS.filter(sc => !opt('--screens') || opt('--screens').split(',').includes(sc.name));
  const cases = CASES.filter(c => !only || only.includes(c.id));
  const s = await Session.open();
  if (args.includes('--mutants')) {
    try { await runMutants(s, cases, screens, host); } finally { await s.close(); }
    if (fs.existsSync(OUT)) fs.writeFileSync(SUMMARY, summary(JSON.parse(fs.readFileSync(OUT, 'utf8'))));
    return;
  }
  const out = doc || { date: null, runs: {} };
  Object.assign(out, { date: new Date().toISOString().slice(0, 10), host, device: device(), stack: stack(s), settings: await s.settings() });
  const save = () => { fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n'); };
  const total = screens.length * cases.length;
  let done = screens.reduce((k, sc) => k + cases.filter(c => out.runs[`${c.id}|${sc.name}`]).length, 0);
  try {
    for (const sc of screens) {
      // toast cases first: the toast is in the source for a few seconds only
      const todo = cases.filter(c => !out.runs[`${c.id}|${sc.name}`]).sort((a, b) => /Toast/.test(b.xpath) - /Toast/.test(a.xpath));
      if (!todo.length) continue;
      await launch(sc);
      console.log(`screen ${sc.name}: ${todo.length} cases`);
      for (const c of todo) {
        const r = await runCase(s, c);
        out.runs[`${c.id}|${sc.name}`] = { case: c.id, screen: sc.name, expect: c.expect, ...r };
        save();
        done++;
        if (r.outcome !== 'EQUAL' && r.outcome !== 'XPATH_ONLY' && c.expect !== 'unsupported') console.log(`  ${c.id} ${r.outcome}`);
        if (done % 20 === 0) console.log(`  ${done}/${total}`);
      }
    }
  } finally { await s.close(); }
  fs.writeFileSync(SUMMARY, summary(out));
  console.log(`done ${done}/${total} → ${path.relative(process.cwd(), SUMMARY)}`);
  decide(out.runs);
})().catch(e => { console.error(e); process.exit(1); });
