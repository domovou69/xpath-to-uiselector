#!/usr/bin/env node
// Command line and the public API: convert, scanText, scanPath. The work is done in lib/.
'use strict';

const { existsSync } = require('fs');
const { convert } = require('./lib/converter');
const { scanText, scanPath } = require('./lib/scanner');

const USAGE = `xpath-to-uiselector: convert Appium XPath locators in Android tests to UiSelector

Usage: xpath-to-uiselector <file-or-folder> [--write] [--loose] [--appium3] [--json]

Without flags it shows what would change and writes nothing. Every XPath in the scanned files is a candidate, web XPaths
included: point it at your Android tests.

  --write     save the changes in place; run it on a clean git tree
  --loose     also change the locators that are close; by default only exact ones are changed
  --appium3   for Appium 3 (UiAutomator2 server 10.x): no class patterns (contains(@class, ...), a choice of classes),
              because findElements loses elements with classNameMatches there
  --json      print the report as JSON
  --help      show this help
  --version   show the version

Every locator is one of
  exact        the UiSelector finds the same elements in the same order; in a findElement call, the same element
  close        it can differ, the warning says how
  unsupported  no UiSelector finds the same elements, the reason says why
  ignored      not an Android XPath locator, left out of the percentages

A locator that is not changed has a blocked code: needs-loose, no-call, call-not-supported, client-not-supported or
string-not-writable.

Exit code: 0 done, 1 wrong arguments, 2 some files could not be read or written.`;

const FLAGS = new Set(['--write', '--loose', '--appium3', '--json', '--help', '-h', '--version']);

function fail(message) {
  console.error(`${message}\nRun with --help to see the usage.`);
  process.exit(1);
}

function text({ mode, files, summary, records, errors }) {
  const out = [];
  let file = null;
  for (const r of records) {
    if (r.file !== file) { file = r.file; out.push('', file); }
    const state = r.edit ? (mode === 'write' ? ', changed' : ', would change') : r.blocked ? ', not changed' : '';
    out.push(`  ${r.line}  ${r.status}${state}`);
    if (r.edit) {
      const { from, to } = r.edit.call || { from: '', to: '' };
      out.push(`    - ${from && `${from}  `}${r.xpath}`, `    + ${to && `${to}  `}${r.edit.string}`);
    } else {
      out.push(`    ${r.xpath}`);
      if (r.locator) out.push(`    UiSelector: ${r.locator}`);
    }
    for (const w of r.warnings || []) out.push(`    warning: ${w}`);
    if (r.reason) out.push(`    reason: ${r.reason.message}`);
    if (r.blocked) out.push(`    ${r.blocked.code}: ${r.blocked.message}`);
    if (r.hint) out.push(`    hint: ${r.hint}`);
  }
  out.push('', `${files} files read, ${records.length} XPath locators found`,
    `  exact ${summary.exact}, close ${summary.close}, unsupported ${summary.unsupported}, ignored ${summary.ignored}`,
    `  ${mode === 'write' ? 'changed' : 'would change'}: ${summary.edits}`, `  UiSelector only in this report: ${summary.blocked}`);
  if (mode === 'preview' && summary.edits) out.push('Nothing was written. Add --write to save the changes.');
  if (records.some(r => r.blocked?.code === 'needs-loose')) out.push('Close locators are changed with --loose.');
  for (const e of errors) out.push(`not processed: ${e.file}: ${e.error}`);
  return out.join('\n').trimStart();
}

function main(argv) {
  const flags = new Set(argv.filter(a => a.startsWith('-'))), paths = argv.filter(a => !a.startsWith('-'));
  if (flags.has('--help') || flags.has('-h')) { console.log(USAGE); return; }
  if (flags.has('--version')) { console.log(require('./package.json').version); return; }
  const unknown = [...flags].filter(f => !FLAGS.has(f));
  if (unknown.length) fail(`Unknown flag: ${unknown.join(', ')}`);
  if (paths.length !== 1) fail(paths.length ? 'Only one file or folder at a time.' : 'Name the file or folder with the tests.');
  if (!existsSync(paths[0])) fail(`Not found: ${paths[0]}`);

  const report = scanPath(paths[0], { write: flags.has('--write'), loose: flags.has('--loose'), appium3: flags.has('--appium3') });
  console.log(flags.has('--json') ? JSON.stringify(report, null, 2) : text(report));
  if (report.errors.length) process.exitCode = 2;
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { convert, scanText, scanPath };
