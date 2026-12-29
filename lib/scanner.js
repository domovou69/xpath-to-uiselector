// Finds XPath locators in test sources and rewrites them: the strategy of the call and the string together.
//
//   scanText(content, ext, opts) → { records, output }   output: the new text (the same text when nothing changes)
//   scanPath(path, opts) → report                        the report of contract/report.schema.json
//   opts.write    save the files (scanPath)
//   opts.loose    also change `close`; without it only `exact` is changed
//   opts.appium3  no conversion that needs classNameMatches (lib/converter.js)
//   opts.file     the name in the records of scanText
//   opts.usedNames  { xpath, base }: names that the other JS/TS files of the folder use (usedNames in lib/context.js)
//   opts.convert  (xpath, { placeholders, decrement, appium3, marker }) => the result of convert(). Tests pass their own to
//                 exercise the scanner alone; `marker` is the strategy call around the string.
//
// A record is described in contract/README.md. `exact` is about the call: //A//B is exact in findElement and close in
// findElements or in a call the scanner does not know (lib/call.js).
//
// A converted locator is written back only where the strategy goes with it:
//   - the string is passed to an XPath strategy call the client can switch to UiAutomator: the call and the string are
//     rewritten together;
//   - a JS/TS string with no strategy call: a WebdriverIO selector, written as `android=new UiSelector()…`, unless its name
//     is passed to an XPath call or joined with more text, in this file or another one of the folder;
// otherwise the file is left alone and the record has `blocked` and the UiSelector.
const { readdirSync, lstatSync, statSync, readFileSync, writeFileSync, renameSync, chmodSync, unlinkSync } = require('fs');
const { join, extname, dirname, relative } = require('path');
const { convert: convertXpath } = require('./converter');
const { findCall } = require('./call');
const { findXpathStrategy, rewriteStrategy } = require('./strategy');
const { maskComments, restOfArgument, SAME_LOCATOR, MORE_TEXT, enclosingXpathCall, nameOf, usedNames, joinedNames } = require('./context');
const { LANGUAGE_BY_EXTENSION, literalKind, decodeLiteral, encodeLiteral, decrementHoles } = require('./literal');

const FILE_EXTENSIONS = [
  // JS / TS ecosystem (WebdriverIO, Appium JS/TS clients)
  '.js', '.mjs', '.cjs', '.ts', '.mts', '.cts', '.jsx', '.tsx',
  // JVM (Java / Kotlin / Groovy Appium & Selenium clients)
  '.java', '.kt', '.kts', '.groovy',
  // Python (Appium-Python-Client, pytest-bdd)
  '.py',
  // Ruby (appium_lib)
  '.rb',
  // .NET (Appium dotnet driver)
  '.cs',
  // PHP
  '.php',
  // Data / config / BDD files that often hold page-object locators
  '.json', '.yaml', '.yml', '.xml', '.feature', '.properties', '.txt',
];

// Directories we never want to descend into — scanning them is slow and, worse,
// would rewrite locator-looking strings inside third-party/build artifacts.
const IGNORE_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'coverage', '.cache', '.gradle']);

// A dotted class name as an XPath step: android.widget.Button, androidx.x.Y,
// com.app.ui.CustomView$Inner. The last segment starts upper-case, which keeps
// host names and file names (//cdn.example.com/lib.js) out.
const CLASS_STEP = /(?:^|\/)(?:[A-Za-z_$][\w$]*\.)+[A-Z][\w$]*(?=$|[/[])/;

// Pre-filter for the file scanner. A string can start with `//` for reasons
// that have nothing to do with locators — protocol-relative URLs, comments
// lifted into strings — so it must also carry an XPath signal. Web XPaths are
// not told apart from Android ones: the user picks the folder and reviews the
// preview (PLAN.md, decision 4). Correctness is decided later by the converter.
function isLikelyXpathLocator(str) {
  // Strip outer grouping parens so `(//xpath)[n]` is treated the same as
  // `//xpath`. lastIndexOf(')') finds the group-close even when a quoted
  // attribute value contains a ')' character (e.g. [@text="a)b"]).
  let core = str;
  if (str.startsWith('(/')) {
    const closeIdx = str.lastIndexOf(')');
    if (closeIdx > 0) core = str.slice(1, closeIdx);
  }

  // `/hierarchy` is the root of UiAutomator2's page source: absolute paths
  // copied from Appium Inspector start there.
  const absolute = /^\/hierarchy(?=$|[/[])/.test(core);
  if (!core.startsWith('//') && !absolute) return false;

  const hasSignal =
    absolute ||
    /\[[^\]]*\]/.test(core) || // any predicate (e.g. //*[@text="OK"], //X[1])
    CLASS_STEP.test(core) || // //android.widget.Button
    /XCUIElementType[A-Za-z]+/.test(core); // iOS: counted, then skipped
  if (!hasSignal) return false;

  // Bracket balance check on the core only (outer [n] index excluded).
  const open = (core.match(/\[/g) || []).length;
  const close = (core.match(/\]/g) || []).length;
  return open === close;
}

// Walks `dir` depth-first, invoking `callback` for every regular file.
//
// Symlinks (and Windows directory junctions, which lstat also reports as links)
// are never followed. Following them lets a link inside the target tree point
// anywhere on disk, and --write would then rewrite files the user never asked
// us to touch — plus a link cycle would recurse until ELOOP. A skipped
// directory link is announced, since it may hide files the user expected to see.
//
// A directory we cannot read goes to `onError` and is stepped over: one
// permission-denied folder should not throw away the whole scan, and the CLI
// exits non-zero, so a CI run does not look complete when it is not.
function walkDir(dir, callback, onError = () => {}) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch (e) {
    onError(dir, `cannot read directory: ${e.code || e.message}`);
    return;
  }

  entries.forEach(entry => {
    const entryPath = join(dir, entry);
    let stat;
    try {
      stat = lstatSync(entryPath);
    } catch (e) {
      onError(entryPath, `cannot stat: ${e.code || e.message}`);
      return;
    }

    if (stat.isSymbolicLink()) {
      if (!IGNORE_DIRS.has(entry)) console.error(`[skip] symlink not followed: ${entryPath}`);
      return;
    }
    if (stat.isDirectory()) {
      if (IGNORE_DIRS.has(entry)) return;
      walkDir(entryPath, callback, onError);
    } else if (stat.isFile()) {
      callback(entryPath);
    }
  });
}

// The last platform key (`android:` / `ios:`) before the string, scanning back
// to the nearest property boundary (comma / semicolon / closing brace or
// bracket). Handles ternaries like `ios: cond ? a : '//x'` and keys on the
// previous line (`ios:\n  '//x'`) without leaking into a sibling property.
function platformKey(content, offset) {
  const lineStart = content.lastIndexOf('\n', offset - 1) + 1;
  let contextStart = lineStart > 0 ? lineStart - 1 : 0;
  while (contextStart > 0 && !/[,;}\]]/.test(content[contextStart])) contextStart--;
  if (contextStart > 0) contextStart++; // skip past the boundary char itself
  const prefix = content.slice(contextStart, offset);
  const re = /(?<![a-zA-Z_$0-9])['"]?(android|ios)['"]?\s*:/g;
  let last = null;
  let m;
  while ((m = re.exec(prefix)) !== null) last = m[1];
  return last;
}

// A string prefix that changes how the literal reads: Python r"" / f"",
// C# @"" / $"".
function literalPrefix(content, start, ext) {
  const lang = LANGUAGE_BY_EXTENSION[ext];
  const before = content.slice(Math.max(0, start - 3), start);
  const m = lang === 'python' ? /(?<![\w])([rRfFbBuU]{1,2})$/.exec(before)
    : lang === 'csharp' ? /(\$@|@\$|\$|@)$/.exec(before) : null;
  return m ? m[1] : '';
}

// `"…" + expr + "…"` after a literal: the pieces join into one locator, the
// expressions become runtime values (PLAN.md section 2). An expression is a
// name with member access, calls and indexes, no strings inside.
const EXPR = String.raw`[A-Za-z_$][\w$]*(?:\s*(?:\.\s*[A-Za-z_$][\w$]*|\([^()'"\`\n]*\)|\[[^\[\]'"\`\n]*\]))*`;
function concatenation(content, pos, quote) {
  const parts = [];
  const re = new RegExp(String.raw`^(\s*\+\s*${EXPR}\s*\+\s*)${quote}((?:\\.|(?!${quote})[^\\])*)${quote}`, 's');
  for (;;) {
    const m = re.exec(content.slice(pos, pos + 2000));
    if (!m) break;
    parts.push({ between: m[1], raw: m[2] });
    pos += m[0].length;
  }
  return parts.length ? { parts, end: pos } : null;
}

// The literal (or chain) is itself one operand of a larger `+`: a runtime
// value before or after it is not inside any literal.
function concatenated(content, start, end) {
  return /(?<!\+)\+\s*$/.test(content.slice(Math.max(0, start - 40), start)) || /^\s*\+(?![+=])/.test(content.slice(end, end + 40));
}

// %s and {} take the next argument each, so they must stay in the order of the source. %1$s and {0} can move.
const NEXT_ARGUMENT = /^(?:%[^$]*|\{(?::[^}]*)?\})$/;
function sameArguments(a, b, placeholders) {
  const order = text => [...text].filter(ch => NEXT_ARGUMENT.test(placeholders.get(ch) ?? '')).join('');
  return order(a) === order(b);
}

// Write to a temporary file next to the target, then rename it over the target:
// a crash or a full disk mid-write leaves the original file whole instead of
// cut short. The temporary file takes the original's permission bits.
function writeAtomic(filePath, text) {
  const tmp = `${filePath}.xpath-to-uiselector.tmp`;
  try {
    writeFileSync(tmp, text, 'utf8');
    chmodSync(tmp, statSync(filePath).mode & 0o7777);
    renameSync(tmp, filePath);
  } catch (e) {
    try { unlinkSync(tmp); } catch {}
    throw e;
  }
}

// Read as bytes and confirm the content survives a utf8 round-trip before
// going near it. Decoding a latin-1 / UTF-16 file as utf8 replaces every
// undecodable byte with U+FFFD across the WHOLE file, so writing it back
// destroys the entire file rather than editing one locator. Such a file is null.
function readUtf8(p) {
  const buf = readFileSync(p);
  const content = buf.toString('utf8');
  return Buffer.from(content, 'utf8').equals(buf) ? content : null;
}

function scanText(content, ext, opts = {}) {
  const convert = opts.convert || convertXpath;
  const file = opts.file ?? `input${ext}`;
  const lang = LANGUAGE_BY_EXTENSION[ext];
  const records = [];

  // Any quoted string whose content starts like an XPath: `//`, `(//`,
  // `/hierarchy` or `(/hierarchy`. isLikelyXpathLocator() is what keeps us from
  // rewriting URLs and comments.
  //
  // `[^\\]` in the tail is load-bearing: with a bare `.`, both `\\.` and
  // `(?!\1).` match a backslash, so a run of backslashes in an unterminated
  // string backtracks exponentially and the scan hangs (~23s at 42 chars). The
  // `s` flag means it would scan to EOF looking for a close quote. Windows
  // paths in a .json/.properties file are enough to trigger it.
  const strictRegex = /(['"`])((?:\(?\/\/|\(?\/hierarchy)(?:\\.|(?!\1)[^\\])*)\1/gs;

  let masked = null, names = null; // the text without comments, the names in use: on first need
  const code = () => (masked ??= maskComments(content, lang === 'python' || lang === 'ruby'));

  const edits = [];
  let line = 1, counted = 0;

  let m;
  while ((m = strictRegex.exec(content)) !== null) {
    const quote = m[1];
    const start = m.index;
    let end = start + m[0].length;
    const chain = concatenation(content, end, quote);
    const pieces = [m[2], ...(chain ? chain.parts.map(p => p.raw) : [])];
    // The pre-filter sees the joined text with a stand-in for each runtime value.
    if (!isLikelyXpathLocator(pieces.join('x'))) continue;
    if (chain) {
      end = chain.end;
      strictRegex.lastIndex = end;
    }
    const old = content.slice(start + 1, end - 1);

    for (; counted < start; counted++) if (content[counted] === '\n') line++;
    const add = outcome => records.push({ file, line, xpath: old, ...outcome });
    const none = (status, code, message) => add({ status, reason: { code, message } });

    // iOS locators: under an `ios:` key of a dual-platform page object
    // (CodeceptJS `{ ios: '…', android: '…' }`), or naming XCUIElementType*
    // outside quoted values.
    const structure = pieces.join('x').replace(/(['"`])(?:\\.|(?!\1)[^\\])*\1/g, '""');
    if (platformKey(content, start) === 'ios' || structure.includes('XCUIElementType')) {
      none('ignored', 'other-platform', 'an iOS locator');
      continue;
    }

    if (concatenated(content, start, end)) {
      none('unsupported', 'unreadable-string', 'built by concatenation with a value outside the string literals');
      continue;
    }

    const strategy = findXpathStrategy(content, start, ext);
    const rest = strategy ? restOfArgument(code(), end, lang, strategy) : '';
    if (MORE_TEXT.test(rest)) {
      none('unsupported', 'unreadable-string', 'joined with more text after the string');
      continue;
    }

    // Decode the literal (and the pieces of a concatenation) to the runtime
    // value; runtime parts become placeholder characters.
    const kind = literalKind(ext, quote, literalPrefix(content, start, ext), content.slice(end, end + 40));
    const decoded = decodeLiteral(m[2], kind, quote, pieces.join(''));
    let value = decoded && decoded.value;
    const placeholders = decoded ? decoded.placeholders : new Map();
    for (const part of (decoded && chain ? chain.parts : [])) {
      const piece = decodeLiteral(part.raw, kind, quote);
      if (!piece) { value = null; break; }
      const hole = decoded.free();
      placeholders.set(hole, `${quote}${part.between}${quote}`);
      // Renamed in one pass: a fresh name may equal another of the piece's own.
      const rename = new Map();
      for (const [ch, text] of piece.placeholders) {
        const fresh = decoded.free();
        placeholders.set(fresh, text);
        rename.set(ch, fresh);
      }
      value += hole + [...piece.value].map(ch => rename.get(ch) ?? ch).join('');
    }
    if (value === null) {
      none('unsupported', 'unreadable-string', 'the string literal has an escape this tool does not read');
      continue;
    }

    const marker = strategy ? strategy.marker : null;
    const keys = new Set(placeholders.keys());
    const result = convert(value, { placeholders: keys, decrement: decrementHoles(placeholders, kind, decoded.free), appium3: !!opts.appium3, marker });
    if (!result.locator) {
      add({ status: result.status, reason: result.reason, ...(result.hint ? { hint: result.hint } : {}) });
      continue;
    }

    const call = findCall(content, strategy ? strategy.start : start);
    const warnings = call.one && result.findElement ? [] : result.warnings;
    const out = {
      status: warnings.length ? 'close' : 'exact',
      strategy: result.strategy,
      // The UiSelector as the user will read it: runtime parts back in place.
      locator: [...result.locator].map(ch => placeholders.get(ch) ?? ch).join(''),
      warnings,
      ...(call.name ? { call: call.name } : {}),
    };
    const blocked = (code, message) => add({ ...out, blocked: { code, message } });

    let locator = result.locator;
    let markerText = null;
    if (strategy) {
      if (lang === 'php') { blocked('client-not-supported', 'PHP calls are not rewritten'); continue; }
      markerText = rewriteStrategy(content.slice(strategy.start, strategy.end), ext, content);
      if (!markerText) { blocked('call-not-supported', `${marker} has no UiAutomator form`); continue; }
      if (!SAME_LOCATOR.test(rest)) { blocked('call-not-supported', `the string is only a part of the argument of ${marker}`); continue; }
    } else if (lang === 'js') {
      const around = enclosingXpathCall(content, code(), start, ext);
      if (around) { blocked('call-not-supported', `the string is only a part of the argument of ${around.marker}`); continue; }
      const name = nameOf(code(), start);
      if (name === undefined) { blocked('no-call', 'the function or list around the string is too long to find its name: check where it is used'); continue; }
      if (name) {
        names ??= { ...usedNames(content), joined: joinedNames(content) };
        if (names.xpath.has(name) || opts.usedNames?.xpath.has(name)) { blocked('no-call', `${name} is passed to an XPath call: change the strategy there`); continue; }
        if (names.joined.has(name) || opts.usedNames?.base.has(name)) { blocked('no-call', `${name} is joined with other text: a base path, not a whole selector`); continue; }
      }
      locator = `android=${locator}`;
    } else {
      blocked('no-call', lang && lang !== 'json' ? 'no XPath call around the string: change the strategy where the string is used' : 'a data file: change the strategy where the string is used');
      continue;
    }

    if (!sameArguments(value, result.locator, placeholders)) { blocked('string-not-writable', 'the UiSelector needs the format arguments in another order'); continue; }
    const encoded = encodeLiteral(locator, kind, quote, placeholders);
    if (encoded === null) { blocked('string-not-writable', 'the UiSelector cannot be written in this kind of string'); continue; }
    // last, so that `needs-loose` is given only when nothing else blocks the record
    if (warnings.length && !opts.loose) { blocked('needs-loose', 'close: the UiSelector can differ from the XPath; add --loose to write it'); continue; }

    edits.push({ start: start + 1, end: end - 1, text: encoded });
    if (markerText) edits.push({ start: strategy.start, end: strategy.end, text: markerText });
    const name = text => text.replace(/\s+/g, ' ').replace(/ ?\($/, '');
    add({ ...out, edit: { string: quote + encoded + quote, ...(markerText ? { call: { from: name(marker), to: name(markerText) } } : {}) } });
  }

  let output = content;
  for (const e of edits.sort((a, b) => b.start - a.start)) output = output.slice(0, e.start) + e.text + output.slice(e.end);
  return { records, output };
}

function scanPath(target, opts = {}) {
  const isDir = statSync(target).isDirectory();
  const root = isDir ? target : dirname(target);
  // Paths relative to the scan root, so ten index.ts files stay ten different rows; `/` on Windows too.
  const name = p => relative(root, p).replace(/\\/g, '/') || '.';
  const records = [];
  const errors = [];
  let files = 0;
  const onError = (p, error) => errors.push({ file: name(p), error });
  const used = { xpath: new Set(), base: new Set() };
  const scan = p => {
    let step = 'read';
    try {
      const content = readUtf8(p);
      if (content === null) { onError(p, 'not valid UTF-8'); return; }
      step = 'process';
      const { records: found, output } = scanText(content, extname(p).toLowerCase(), { ...opts, file: name(p), usedNames: used });
      step = 'write';
      if (opts.write && output !== content) writeAtomic(p, output);
      files++;
      records.push(...found);
    } catch (e) { onError(p, `cannot ${step}: ${e.code || e.message}`); }
  };
  const paths = [];
  const add = p => { if (FILE_EXTENSIONS.includes(extname(p).toLowerCase())) paths.push(p); };
  if (isDir) walkDir(target, add, onError);
  else add(target);

  // First the names that the JS/TS files use as an XPath or a base path: the constant is often in another file
  for (const p of paths.length > 1 ? paths : []) {
    if (LANGUAGE_BY_EXTENSION[extname(p).toLowerCase()] !== 'js') continue;
    let content = null;
    try { content = readUtf8(p); } catch {} // reported by scan()
    if (content === null) continue;
    const names = usedNames(content);
    for (const key of ['xpath', 'base']) for (const n of names[key]) used[key].add(n);
  }
  paths.forEach(scan);

  const n = of => records.filter(of).length;
  const summary = {
    ...Object.fromEntries(['exact', 'close', 'unsupported', 'ignored'].map(status => [status, n(r => r.status === status)])),
    edits: n(r => r.edit), blocked: n(r => r.blocked),
  };
  return {
    format: 1, tool: 'xpath-to-uiselector', version: require('../package.json').version, mode: opts.write ? 'write' : 'preview',
    options: { loose: !!opts.loose, appium3: !!opts.appium3 }, files, summary, records, errors,
  };
}

module.exports = { FILE_EXTENSIONS, isLikelyXpathLocator, walkDir, scanText, scanPath };
