// What is newly possible and needs the maintainer's decision (implement or defer), printed by every upstream check
// and device run:
//   - "Possible new conversions" in docs/known-issues.md: possible, deferred;
//   - "New capability": a skip case of audit/spec/cases.js whose probe (the UiSelector the rule keeps the converter
//     from writing) now finds the same elements as the XPath, and audit/new-capabilities.json has no decision on it.
//     Implementing it makes the case exact or close; deferring it adds the case with a reason to that file.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ISSUES = path.join(__dirname, '..', 'docs', 'known-issues.md');
const DECIDED = path.join(__dirname, 'new-capabilities.json');
const HEADING = '## Possible new conversions';

// The rows of the table under the heading, as [conversion, why not now].
function possibleConversions(md = fs.readFileSync(ISSUES, 'utf8')) {
  const at = md.indexOf(`\n${HEADING}\n`);
  if (at < 0) throw new Error(`${path.basename(ISSUES)}: no "${HEADING}" section`);
  const section = md.slice(at + HEADING.length + 2).split(/\n## /)[0];
  return section.split('\n').filter(l => l.startsWith('|')).slice(2)
    .map(l => l.slice(1, -1).split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|')));
}

// `runs`: the pairs of a device run (`<case>|<screen>`). A case is judged only when every screen ran, the probe
// agreed on all of them and the XPath found something on at least one.
function newCapabilities(runs, cases, screens, decided = JSON.parse(fs.readFileSync(DECIDED, 'utf8')).decided) {
  return cases.filter(c => c.expect === 'unsupported' && !decided[c.id]).flatMap(c => {
    const rs = screens.map(sc => runs[`${c.id}|${sc}`]).filter(Boolean);
    const agrees = rs.length === screens.length && rs.every(r => r.probe?.outcome === 'EQUAL') && rs.some(r => r.xpath.n > 0);
    return agrees ? [{ id: c.id, xpath: c.xpath, reason: c.reason, probe: rs[0].probe.uiselector }] : [];
  });
}

function possibleText() {
  const rows = possibleConversions();
  return [`Possible new conversions, deferred (${rows.length}; docs/known-issues.md):`,
    ...(rows.length ? rows.map(([what, why]) => `- ${what}: ${why}`) : ['- none'])].join('\n');
}

const newText = found => found.map(f => `New capability: ${f.id} \`${f.xpath}\`: the probe \`${f.probe}\` now finds the same elements as the XPath (skipped because: ${f.reason}). `
  + 'Implement it, or record why not in audit/new-capabilities.json and under "Possible new conversions" in docs/known-issues.md.').join('\n');

module.exports = { possibleConversions, newCapabilities, possibleText, newText };
