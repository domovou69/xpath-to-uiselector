// Mutants: wrong UiSelectors made from a right one, the kinds of error a converter could make. The device runs them
// next to the XPath; a mutant whose result no screen tells apart from the right one survives, and shows that the
// screens could not catch that error. One list for both runners:
//   fuzz.js --mutants   on the R fuzz screens, only the kinds without `s` (the 19 it has always run)
//   run.js --mutants    on the S screens, every kind; the kinds marked `s` were added for constructs of the S cases
// Each kind is [name, f, flags]: f(uiselector) returns the mutant, or the same string when the kind does not apply.
'use strict';

const crypto = require('node:crypto');
const { parseUiSelector } = require('../../lib/uiselector');

const STR = String.raw`"((?:[^"\\]|\\.)*)"`;
// a call with a string, boolean or int argument (no nested selector)
const CALL = String.raw`\.\w+\((?:"(?:[^"\\]|\\.)*"|\w+)\)`;
const META = /[\\^$.|?*+()[\]{}]/g;
const esc = v => v.replace(META, '\\$&');
const cased = v => v.toLowerCase() !== v.toUpperCase();
// the string argument of the first text/description *Matches call
const textRegex = u => /\.(?:text|description)Matches\("((?:[^"\\]|\\.)*)"\)/.exec(u)?.[1];
// a regex with its escapes, character classes and (?s:.*) groups taken out: what is left of its syntax
const bare = rx => rx.replace(/\(\?s:\.\*\)/g, '').replace(/\\./g, '').replace(/\[(?:[^\]\\]|\\.)*\]/g, '');

// the top-level branches of a regex (`|` outside groups and classes)
function branches(rx) {
  const out = [];
  let depth = 0, cls = false, from = 0;
  for (let i = 0; i < rx.length; i++) {
    const ch = rx[i];
    if (ch === '\\') { i++; continue; }
    if (cls) { if (ch === ']') cls = false; continue; }
    if (ch === '[') cls = true;
    else if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === '|' && depth === 0) { out.push(rx.slice(from, i)); from = i + 1; }
  }
  out.push(rx.slice(from));
  return out;
}

const MUTANTS = [
  // the case-insensitive methods the converter never emits (SEL-02)
  ['contains → *Contains', u => {
    const re = /\.(text|description|resourceId)Matches\("\(\?s\)\.\*([\w ]+)\.\*"\)/, m = re.exec(u);
    // only where a letter has a case: *Contains differs from the regex by its case folding (an equivalent mutant otherwise)
    return m && m[2].toLowerCase() !== m[2].toUpperCase() ? u.replace(re, '.$1Contains("$2")') : u;
  }],
  ['eq → *StartsWith', u => u.replace(new RegExp(`\\.(text|description)\\(${STR}\\)`), '.$1StartsWith("$2")')],
  ['eq → *Contains', u => u.replace(new RegExp(`\\.(text|description)\\(${STR}\\)`), '.$1Contains("$2")')],
  ['no className', u => (/\)\.\w+\(/.test(u.replace(/^new UiSelector\(\)\.className\("[^"]*"\)/, '')) ? u.replace(/^(new UiSelector\(\))\.className\("[^"]*"\)/, '$1') : u)],
  ['first criterion dropped', u => { const m = /^new UiSelector\(\)(\.\w+\((?:"(?:[^"\\]|\\.)*"|\w+)\))(\.\w+\()/.exec(u); return m ? u.replace(m[1], '') : u; }],
  ['last criterion dropped', u => { const m = /^(new UiSelector\(\)\.\w+\((?:"(?:[^"\\]|\\.)*"|\w+)\).*)(\.\w+\((?:"(?:[^"\\]|\\.)*"|\w+)\))$/.exec(u); return m && !/childSelector/.test(u) ? m[1] : u; }],
  ['instance + 1', u => u.replace(/\.instance\((\d+)\)/, (_, n) => `.instance(${+n + 1})`)],
  ['index + 1', u => u.replace(/\.index\((\d+)\)/, (_, n) => `.index(${+n + 1})`)],
  ['boolean flipped', u => u.replace(/\.(checked|checkable|clickable|enabled|focusable|focused|longClickable|scrollable|selected)\((true|false)\)/, (_, m, v) => `.${m}(${v === 'true' ? 'false' : 'true'})`)],
  ['plain → regex, no anchor', u => u.replace(new RegExp(`\\.(text|description|resourceId)\\(${STR}\\)`), (_, m, v) => `.${m}Matches("(?s).*${v.replace(/[\^$.|?*+()[\]{}]/g, '\\$&')}.*")`)],
  ['text ↔ description', u => u.replace(/\.(text|description)(Matches|Contains|StartsWith)?\(/, (_, a, r) => `.${a === 'text' ? 'description' : 'text'}${r || ''}(`)],
  ['resource id without package', u => u.replace(/\.resourceId\("[^"]*:id\/([^"]*)"\)/, '.resourceId("$1")')],
  ['regex unescaped', u => (/Matches\(/.test(u) ? u.replace(/\\([.^$|?*+()[\]{}])/g, '$1') : u)],
  ['plain → unescaped regex', u => u.replace(new RegExp(`\\.(text|description|resourceId)\\(${STR}\\)`), (m0, m, v) => (/[.^$|?*+()[\]{}]/.test(v) ? `.${m}Matches("${v}")` : m0))],
  // textMatches and descriptionMatches compile with DOTALL (SEL-03): there (?s) changes nothing
  ['(?s) dropped', u => (/(resourceId|className|packageName)Matches\("\(\?s\)/.test(u) ? u.replace(/((?:resourceId|className|packageName)Matches\(")\(\?s\)/, '$1') : u)],
  // only where a letter has a case: on other values (?i) changes nothing (an equivalent mutant)
  ['(?i) added', u => { const m = /Matches\("((?:[^"\\]|\\.)*)"/.exec(u); const body = m && m[1].replace(/\(\?[a-z-]*:?/g, '').replace(/\\./g, ''); return body && body.toLowerCase() !== body.toUpperCase() ? u.replace(/Matches\("/, 'Matches("(?i)') : u; }],
  ['className → classNameMatches', u => u.replace(/\.className\("(?:[^"]*\.)?([^".]+)"\)/, '.classNameMatches(".*$1")')],
  ['ends → contains', u => u.replace(/(\w+Matches)\("(\(\?s\)\.\*)((?:[^"\\]|\\.)*)"\)/, (m0, m, a, b) => (b.endsWith('.*') ? m0 : `${m}("${a}${b}.*")`))],
  ['starts → contains', u => u.replace(/(\w+Matches)\("\(\?s\)((?:[^"\\]|\\.)*)\.\*"\)/, (m0, m, b) => (b.startsWith('.*') || b.startsWith('(?=') ? m0 : `${m}("(?s).*${b}.*")`))],

  // --- kinds for the S cases (run.js --mutants); fuzz.js has not run them ---
  ['instance − 1', u => u.replace(/\.instance\((\d+)\)/, (m0, n) => (+n > 0 ? `.instance(${n - 1})` : m0)), { s: true }],
  // the position inside a childSelector (instance + 1 moves the outer one)
  ['inner instance + 1', u => ((u.match(/\.instance\(\d+\)/g) || []).length > 1 ? u.replace(/\.instance\((\d+)\)(?![\s\S]*\.instance\()/, (_, n) => `.instance(${+n + 1})`) : u), { s: true }],
  ['index − 1', u => u.replace(/\.index\((\d+)\)/, (m0, n) => (+n > 0 ? `.index(${n - 1})` : m0)), { s: true }],
  // a case-sensitive starts-with where the XPath compares the whole value
  ['eq → regex starts-with', u => u.replace(new RegExp(`\\.(text|description|resourceId)\\(${STR}\\)`), (_, m, v) => `.${m}Matches("(?s)${esc(v)}.*")`), { s: true }],
  // the whole value, but with the case ignored (A02 text("Sign in") must not find "Sign In")
  ['eq → case-insensitive', u => u.replace(new RegExp(`\\.(text|description|resourceId)\\(${STR}\\)`), (m0, m, v) => (cased(v) ? `.${m}Matches("(?i)${esc(v)}")` : m0)), { s: true }],
  // DOTALL back on (SEL-03): the error H11 found; only where a . is left in the group
  ['(?-s:) dropped', u => { const rx = textRegex(u); return rx && /\(\?i?-s:/.test(rx) && bare(rx).includes('.') ? u.replace(/\(\?(i?)-s:/g, '(?$1:') : u; }, { s: true }],
  // UNIX_LINES off: a . or $ then also stops at \r and the other line terminators; text and description only (no
  // resource id, class or package name holds a line terminator)
  ['(?d) dropped', u => { const rx = textRegex(u); return rx && rx.startsWith('(?d)') && /[.$]/.test(bare(rx)) ? u.replace('Matches("(?d)', 'Matches("') : u; }, { s: true }],
  // the container of a descendant step lost: A.childSelector(B) → B
  ['container dropped', u => { const m = new RegExp(String.raw`^new UiSelector\(\)(?:${CALL})*\.childSelector\((new UiSelector\(\)[\s\S]*)\)$`).exec(u); return m ? m[1] : u; }, { s: true }],
  // A.childSelector(B.childSelector(C)) → A.childSelector(C)
  ['middle step dropped', u => { const m = new RegExp(String.raw`^(new UiSelector\(\)(?:${CALL})*\.childSelector\()new UiSelector\(\)(?:${CALL})*\.childSelector\((new UiSelector\(\)[\s\S]*)\)\)$`).exec(u); return m ? `${m[1]}${m[2]})` : u; }, { s: true }],
  // a branch of an `or` / union lost
  ['last branch dropped', u => u.replace(/(\w+Matches)\("((?:[^"\\]|\\.)*)"\)/, (m0, m, rx) => { const b = branches(rx); return b.length > 1 ? `${m}("${b.slice(0, -1).join('|')}")` : m0; }), { s: true }],
  // a condition of an `and` lost: the last (?=.*X)
  ['lookahead dropped', u => { const all = [...u.matchAll(/\(\?=\.\*(?:[^()\\]|\\.)*\)/g)]; if (!all.length) return u; const l = all.at(-1); return u.slice(0, l.index) + u.slice(l.index + l[0].length); }, { s: true }],
];

// the kinds fuzz.js runs (the R fuzz mutants were run with these only)
const FUZZ_KINDS = MUTANTS.filter(([, , f]) => !f?.s);

// [name, mutant] for every kind that applies to `uiselector`
const mutantsOf = (uiselector, kinds = MUTANTS) => kinds.map(([name, f]) => [name, f(uiselector)]).filter(([, u]) => u !== uiselector);

// The mutants of an exact or close S / K case, one per distinct UiSelector: the first kind names it, the other kinds
// that give the same string are listed in `same`. A mutant the server's parser would reject (lib/uiselector.js) is
// left out: an error on the device would kill it without showing anything about the screens.
function caseMutants(c) {
  if ((c.expect !== 'exact' && c.expect !== 'close') || !c.uiselector) return [];
  const by = new Map();
  for (const [kind, ui] of mutantsOf(c.uiselector)) {
    if (!parseUiSelector(ui).ok) continue;
    if (by.has(ui)) by.get(ui).same.push(kind);
    else by.set(ui, { key: `${c.id}|${kind}`, case: c.id, kind, ui, same: [] });
  }
  return [...by.values()];
}

// a screen as the app gets it: a mutant result counts only on the version of the screen it ran on
const screenHash = sc => crypto.createHash('sha256').update(JSON.stringify(sc)).digest('hex').slice(0, 12);

// a lookup that failed: the device's regex compiler rejected the mutant (it is no mutant), or anything else (a
// timeout, a lost session, the case's own lookup failing), which tells nothing and is run again
const invalidRegex = x => x.outcome === 'UISEL_ERROR' && /PatternSyntaxException/.test(x.error || '');
const failed = x => x.outcome === 'OWN_ERROR' || x.outcome === 'UISEL_ERROR' || x.outcome === 'XPATH_ERROR';

// The state of mutant `m` in a mutant run `doc` on the current `screens`: killed (`by` the first screen whose list
// differs), survived (run with its current UiSelector on every current screen, told apart on none), invalid (the
// device rejects its regex: not counted) or not run. A failed lookup is no result.
function mutantState(doc, m, screens) {
  const r = doc?.mutants?.[m.key];
  if (!r || r.ui !== m.ui) return { state: 'not run' };
  const at = sc => (r.screens[sc.name]?.hash === screenHash(sc) ? r.screens[sc.name] : null);
  if (screens.some(sc => at(sc) && invalidRegex(at(sc)))) return { state: 'invalid', r };
  const on = sc => (at(sc) && !failed(at(sc)) ? at(sc) : null);
  const killed = screens.find(sc => on(sc) && on(sc).outcome !== 'EQUAL');
  if (killed) return { state: 'killed', by: killed.name, r };
  return screens.every(on) ? { state: 'survived', r } : { state: 'not run' };
}

// the reasons, shared by the entries below
const EQ = {
  noLT: 'a resource id, class name or package name holds no line terminator, so (?s) changes nothing',
  dotdot: '(?s).*.* is (?s).*',
  look: 'the text equals "OK", which always contains "O": the lookahead adds nothing',
  dgrp: 'every . of the regex is inside a (?s:…) group and it has no $, so UNIX_LINES changes nothing',
  iAlready: 'every letter of the regex is already case-insensitive ((?i), (?i-s:…) or a class such as [aA])',
  c28: 'className("android.widget.ImageButton") already fixes the class: classNameMatches(".*Button.*") adds nothing',
  iClass: 'no class differs from these class names only by case',
  dotPkg: 'an unescaped . in a dotted Java or resource name matches another character only in names no app has',
  lead: 'the regex already starts with .* after its flags: another .* in front adds nothing',
  bracket: '] outside a character class is a literal in Java regex: the same regex',
};
const DEF = {
  pkg: "LocatorLab cannot set a node's package (the framework overwrites it): no screen can hold another package",
};

// Survivors of the S mutant run that no screen element can or should kill, by `case|kind`:
//   equivalent  the mutant selects the same elements as the case on any screen a real app can show (the reason)
//   deferred    a trap is possible but not added; docs/known-issues.md has the row
// `npm run spec:check` fails on a survivor with no entry here and on an entry whose mutant is not a survivor.
const DECISIONS = {
  'C30|starts → contains': { equivalent: EQ.lead },
  'H06|starts → contains': { equivalent: EQ.lead },
  'A05|plain → unescaped regex': { equivalent: EQ.dotPkg },
  'A21|ends → contains': { equivalent: EQ.dotdot },
  'A22|(?s) dropped': { equivalent: EQ.noLT },
  'A27|(?s) dropped': { equivalent: EQ.noLT },
  'C05|(?s) dropped': { equivalent: EQ.noLT },
  'C06|(?s) dropped': { equivalent: EQ.noLT },
  'C07|regex unescaped': { deferred: DEF.pkg },
  'C07|(?s) dropped': { equivalent: EQ.noLT },
  'C07|(?i) added': { deferred: DEF.pkg },
  'C07|starts → contains': { deferred: DEF.pkg },
  'C23|regex unescaped': { equivalent: EQ.dotPkg },
  'C23|(?s) dropped': { equivalent: EQ.noLT },
  'C23|(?i) added': { equivalent: EQ.iClass },
  'C24|(?s) dropped': { equivalent: EQ.noLT },
  'C24|(?i) added': { equivalent: EQ.iClass },
  'C25|(?i) added': { equivalent: EQ.iClass },
  'C26|regex unescaped': { equivalent: EQ.dotPkg },
  'C26|(?i) added': { equivalent: EQ.iClass },
  'C27|regex unescaped': { equivalent: EQ.dotPkg },
  'C27|(?i) added': { equivalent: EQ.iClass },
  'C28|last criterion dropped': { equivalent: EQ.c28 },
  'C28|(?s) dropped': { equivalent: EQ.noLT },
  'C28|(?i) added': { equivalent: EQ.c28 },
  'C29|(?s) dropped': { equivalent: EQ.noLT },
  'C30|(?s) dropped': { equivalent: EQ.noLT },
  'C30|(?i) added': { equivalent: EQ.iAlready },
  'C31|(?s) dropped': { equivalent: EQ.noLT },
  'C32|(?s) dropped': { equivalent: EQ.noLT },
  'D06|lookahead dropped': { equivalent: EQ.look },
  'F03|plain → unescaped regex': { equivalent: EQ.dotPkg },
  'G04|plain → unescaped regex': { equivalent: EQ.bracket },
  'H15|(?i) added': { equivalent: EQ.iAlready },
  'H02|(?i) added': { equivalent: EQ.iAlready },
  'H05|(?i) added': { equivalent: EQ.iAlready },
  'H06|(?i) added': { equivalent: EQ.iAlready },
  'H13|(?i) added': { equivalent: EQ.iAlready },
  'H12|(?d) dropped': { equivalent: EQ.dgrp },
  'L06|(?i) added': { equivalent: EQ.iAlready },
  'X02|regex unescaped': { equivalent: EQ.dotPkg },
  'X02|(?i) added': { equivalent: EQ.iClass },
  'X05|regex unescaped': { equivalent: EQ.dotPkg },
  'X07|regex unescaped': { equivalent: EQ.dotPkg },
  'X07|(?i) added': { equivalent: EQ.iClass },
  'X08|regex unescaped': { equivalent: EQ.dotPkg },
  'X08|(?i) added': { equivalent: EQ.iClass },
  'X09|regex unescaped': { equivalent: EQ.dotPkg },
  'X09|(?i) added': { equivalent: EQ.iClass },
};

module.exports = { MUTANTS, FUZZ_KINDS, mutantsOf, caseMutants, screenHash, mutantState, failed, DECISIONS };
