#!/usr/bin/env node
// npm run spec:check — keeps reference/ and the S cases in step.
//
// Fails when:
//   - a reference row (SRV-/SEL-/XP- id) is not cited by any S case;
//   - a case cites an id that does not exist;
//   - case ids repeat or do not look like A01;
//   - an exact/close case has no UiSelector, or one the server's parser would
//     reject (lib/uiselector.js); a close case has no warning; an unsupported case no reason;
//   - an exact/close S case has a mutant (audit/device/mutants.js) with no result on the current S screens in the
//     newest mutant run (audit/device/results/s-mutants*.json), a survivor has no decision (equivalent or deferred,
//     DECISIONS in mutants.js), or a decision names a mutant that is not a survivor.
const { existsSync, readdirSync, readFileSync } = require('fs');
const { join } = require('path');
const { CASES, K_CASES } = require('./cases');
const { parseUiSelector } = require('../../lib/uiselector');
const { SCREENS } = require('../device/screens');
const { caseMutants, mutantState, DECISIONS } = require('../device/mutants');

const RESULTS = join(__dirname, '..', 'device', 'results');

const REF_DIR = join(__dirname, '..', '..', 'reference');

function referenceIds() {
  const ids = new Map(); // id → file
  for (const file of readdirSync(REF_DIR).filter(f => f.endsWith('.md'))) {
    const text = readFileSync(join(REF_DIR, file), 'utf8');
    for (const m of text.matchAll(/^\| ((?:SRV|SEL|XP)-\d{2}) \|/gm)) {
      if (ids.has(m[1])) throw new Error(`reference id ${m[1]} is defined twice (${ids.get(m[1])}, ${file})`);
      ids.set(m[1], file);
    }
  }
  return ids;
}

// the newest S mutant run (by date, then name), or null
function mutantRun() {
  const files = existsSync(RESULTS) ? readdirSync(RESULTS).filter(f => /^s-mutants(-[\w.-]+)?\.json$/.test(f)) : [];
  const runs = files.map(f => ({ f, doc: JSON.parse(readFileSync(join(RESULTS, f), 'utf8')) }));
  runs.sort((a, b) => (a.doc.date + a.f < b.doc.date + b.f ? 1 : -1));
  return runs[0] || null;
}

// mutants of the exact and close S cases with no run on the current screens, survivors without a decision, decisions
// without a survivor
function checkMutants(problems) {
  const run = mutantRun();
  const rerun = 'run `node audit/device/run.js --mutants --resume --out <name>` on the emulator';
  if (!run) { problems.push(`no S mutant run in audit/device/results/: ${rerun}`); return 0; }
  const survivors = new Set();
  let n = 0;
  for (const c of CASES) {
    const missing = [];
    for (const m of caseMutants(c)) {
      n++;
      const st = mutantState(run.doc, m, SCREENS).state;
      if (st === 'not run') missing.push(m.kind);
      if (st === 'survived') {
        survivors.add(m.key);
        if (!DECISIONS[m.key]) problems.push(`${m.key}: the mutant survives (${m.ui}) and has no decision: add a trap to audit/device/screens.js or a DECISIONS entry in audit/device/mutants.js`);
      }
    }
    if (missing.length) problems.push(`${c.id}: ${missing.length} mutant${missing.length > 1 ? 's' : ''} with no result on the current S screens in ${run.f} (${missing.join(', ')}): ${rerun}`);
  }
  for (const key of Object.keys(DECISIONS)) if (!survivors.has(key)) problems.push(`DECISIONS ${key}: no such survivor in ${run.f}; remove the entry`);
  return n;
}

function check() {
  const problems = [];
  const ids = referenceIds();
  const cited = new Set();
  const seen = new Set();

  for (const c of [...CASES, ...K_CASES]) {
    const where = `${c.id} ${c.xpath}`;
    if (!/^[A-Z]\d{2}$/.test(c.id)) problems.push(`${where}: id must look like A01`);
    if (seen.has(c.id)) problems.push(`${where}: duplicate id`);
    seen.add(c.id);
    if (typeof c.xpath !== 'string' || !c.xpath) problems.push(`${where}: no xpath`);
    if (!Array.isArray(c.refs) || !c.refs.length) problems.push(`${where}: no refs`);
    for (const ref of c.refs || []) {
      if (!ids.has(ref)) problems.push(`${where}: unknown ref ${ref}`);
      cited.add(ref);
    }
    if (c.expect === 'exact' || c.expect === 'close') {
      const parsed = typeof c.uiselector === 'string' ? parseUiSelector(c.uiselector) : { ok: false, error: 'missing' };
      if (!parsed.ok) problems.push(`${where}: uiselector ${parsed.error}`);
      if (c.expect === 'close' && !c.warning) problems.push(`${where}: close case without a warning`);
    } else if (c.expect === 'unsupported') {
      if (!c.reason) problems.push(`${where}: unsupported case without a reason`);
      if (c.uiselector) problems.push(`${where}: unsupported case with a uiselector`);
    } else {
      problems.push(`${where}: expect must be exact, close or unsupported`);
    }
  }

  for (const [id, file] of ids) {
    if (!cited.has(id)) problems.push(`reference ${id} (${file}) is not cited by any S case`);
  }

  const mutants = checkMutants(problems);

  const count = kind => CASES.filter(c => c.expect === kind).length;
  return {
    problems,
    summary: `${CASES.length} S cases (${count('exact')} exact, ${count('close')} close, ${count('unsupported')} unsupported) and ${K_CASES.length} K cases (Compose), ${ids.size} reference rows, all cited; ${mutants} S mutants, each run on the current screens`,
  };
}

if (require.main === module) {
  const { problems, summary } = check();
  if (problems.length) {
    console.error(problems.map(p => `✗ ${p}`).join('\n'));
    console.error(`\n${problems.length} problem${problems.length > 1 ? 's' : ''}`);
    process.exit(1);
  }
  console.log(`✅ ${summary}`);
}

module.exports = { check, referenceIds };
