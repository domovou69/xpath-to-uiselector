#!/usr/bin/env node
// Skill entry point: runs the deterministic xpath-to-uiselector engine on
// locators or source files and prints one JSON report on stdout. Read-only:
// it never writes a file (saving is the main CLI's `--write`).
//
//   node convert.js '<xpath>' ['<xpath>' ...]
//   node convert.js --file locators.txt     one locator per line
//   node convert.js --stdin < locators.txt  same, from stdin
//   node convert.js --scan ./src            source files, as the main CLI sees them
//
// Statuses and codes are those of contract/README.md: exact, close, unsupported, ignored. A scanned locator also has
// `edit` (what --write would save) or `blocked` (why the file is left alone).
//
// Exit codes, 0-2 as in contract/README.md: 0 done, 1 wrong arguments, 2 some files could not be read (the report is still
// printed, with `errors`), 3 engine not found or older than 3.0 (the skill then falls back to the
// rules in references/uiselector-rules.md).
const { existsSync, readFileSync } = require('fs');
const { dirname, join, resolve } = require('path');

const USAGE = `Usage: convert.js [--loose] [--appium3] [--file <list> | --stdin | --scan <file-or-dir>] [locator ...]`;
const NAME = 'xpath-to-uiselector';

// Where the engine comes from, in order: an explicit checkout, the repository
// this skill ships in, an installed npm package (local, then global).
function findEngine() {
  const candidates = [];
  if (process.env.XPATH_TO_UISELECTOR_HOME) {
    candidates.push({ root: resolve(process.env.XPATH_TO_UISELECTOR_HOME), source: 'XPATH_TO_UISELECTOR_HOME' });
  }
  candidates.push({ root: resolve(__dirname, '../../../..'), source: 'repository' });
  for (const base of [process.cwd(), __dirname]) {
    try {
      const pkg = require.resolve(`${NAME}/package.json`, { paths: [base] });
      candidates.push({ root: dirname(pkg), source: 'npm package' });
    } catch { /* not installed here */ }
  }
  const found = candidates.map(check).find(Boolean);
  if (found) return found;
  // `npm root -g` costs a process spawn, so it is the last resort.
  try {
    const globalRoot = require('child_process').execSync('npm root -g', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return check({ root: join(globalRoot, NAME), source: 'global npm package' });
  } catch { /* npm not on PATH */ }
  return null;
}

function check(c) {
  const pkgPath = join(c.root, 'package.json');
  if (!existsSync(join(c.root, 'lib', 'converter.js')) || !existsSync(pkgPath)) return null;
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  // the result format of this script came with 3.0
  if (!existsSync(join(c.root, 'contract')) && Number(pkg.version.split('.')[0]) < 3) return null;
  return pkg.name === NAME ? { ...c, version: pkg.version } : null;
}

// A pasted locator often keeps the quotes of the source line around it.
function unquote(s) {
  const t = s.trim();
  if (t.length > 1 && /^['"`]/.test(t) && t[t.length - 1] === t[0]) return t.slice(1, -1);
  return t;
}

function convertOne(input, lib, uiselector) {
  const none = (status, code, message) => ({ input, status, reason: { code, message } });
  const bare = input.replace(/^android=/, '');
  if (bare.startsWith('new UiSelector()')) {
    const v = uiselector.parseUiSelector(bare);
    return v.ok ? none('ignored', 'already-converted', 'already a UiSelector')
      : none('unsupported', 'check-failed', `the UiSelector would not parse: ${v.error}`);
  }
  if (!/^\(?\/\/|^\(?\/hierarchy/.test(input)) return none('ignored', 'not-xpath', 'not an XPath starting with //, (// or /hierarchy');
  if (input.includes('XCUIElementType')) return none('ignored', 'other-platform', 'an iOS locator');
  return { input, ...lib.convert(input, { appium3: APPIUM3 }) };
}

// --loose: with --scan, `close` locators count as written too; only when the user asks for it
let LOOSE = false;
// --appium3: the project runs Appium 3, so what needs classNameMatches is skipped
let APPIUM3 = false;

function main(argv) {
  const args = [...argv];
  const lines = [];
  let scanTarget = null;
  while (args.length) {
    const a = args.shift();
    if (a === '-h' || a === '--help') { console.log(USAGE); return 0; }
    if (a === '--loose') { LOOSE = true; continue; }
    if (a === '--appium3') { APPIUM3 = true; continue; }
    if (a === '--file') {
      const f = args.shift();
      if (!f) { console.error(USAGE); return 1; }
      try { lines.push(...readFileSync(f, 'utf8').split(/\r?\n/)); } catch (e) { console.error(`Cannot read ${f}: ${e.code || e.message}`); return 1; }
    } else if (a === '--stdin') {
      lines.push(...readFileSync(0, 'utf8').split(/\r?\n/));
    } else if (a === '--scan') {
      scanTarget = args.shift();
      if (!scanTarget) { console.error(USAGE); return 1; }
    } else if (a.startsWith('--')) {
      console.error(`Unknown flag: ${a}\n${USAGE}`);
      return 1;
    } else {
      lines.push(a);
    }
  }
  const inputs = lines.map(unquote).filter(Boolean);
  if (!inputs.length && !scanTarget) { console.error(USAGE); return 1; }

  const engine = findEngine();
  if (!engine) {
    console.error(`Engine not found. Set XPATH_TO_UISELECTOR_HOME to a checkout of github.com/domovou69/${NAME}, or install it: npm i -g ${NAME}`);
    return 3;
  }
  const lib = require(join(engine.root, `${NAME}.js`));
  const uiselector = require(join(engine.root, 'lib', 'uiselector.js'));

  const results = inputs.map(i => convertOne(i, lib, uiselector));
  const errors = [];
  if (scanTarget) {
    const target = resolve(scanTarget);
    if (!existsSync(target)) { console.error(`Not found: ${target}`); return 1; }
    const report = lib.scanPath(target, { loose: LOOSE, appium3: APPIUM3 });
    results.push(...report.records);
    errors.push(...report.errors);
  }

  const n = of => results.filter(of).length;
  const summary = {
    ...Object.fromEntries(['exact', 'close', 'unsupported', 'ignored'].map(status => [status, n(r => r.status === status)])),
    edits: n(r => r.edit), blocked: n(r => r.blocked),
  };
  console.log(JSON.stringify({ engine: { source: engine.source, version: engine.version, root: engine.root }, summary, results, errors }, null, 2));
  return errors.length ? 2 : 0;
}

process.exitCode = main(process.argv.slice(2));
