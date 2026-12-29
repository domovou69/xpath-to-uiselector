// Zero-dependency test runner: `node xpath-to-uiselector.test.js`
// Exit code is non-zero on any failure. Add a row and re-run.
//
// The scanner is tested with an injected fake converter (`FAKE`), which keeps
// the file handling — preview vs. write, quoting, platform keys, strategy
// rewrites, refusals — independent of the conversion rules. The rules are
// tested on the converter itself: every S case (audit/spec/score.js) plus the
// CONVERTER rows below.
const { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, symlinkSync, chmodSync, statSync, readdirSync } = require('fs');
const { tmpdir } = require('os');
const { join } = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { convert, scanText, scanPath } = require('./xpath-to-uiselector');
const { attempt, STRATEGY } = require('./lib/converter');
const { isLikelyXpathLocator, walkDir } = require('./lib/scanner');
const { checkReport, checkResult } = require('./contract/check');

let passed = 0;
let failed = 0;
const ok = () => { passed++; };
const fail = msg => { failed++; console.log(`  ✗ ${msg}`); };

const CLI = join(__dirname, 'xpath-to-uiselector.js');
const OUT = 'new UiSelector().className("android.widget.Button").text("OK")';
// Converts everything to OUT; a grouped position gets a warning.
const FAKE = xpath => {
  const warnings = xpath.startsWith('(') ? ['close form'] : [];
  return { status: warnings.length ? 'close' : 'exact', strategy: STRATEGY, locator: OUT, warnings, findElement: !warnings.length };
};

function makeTempRoot(prefix = 'uisel-test-') {
  return mkdtempSync(join(tmpdir(), prefix));
}

// The records of `source` and the text after it. `r` is the first record.
function scan(name, source, opts = {}) {
  const { records, output } = scanText(source, name.slice(name.lastIndexOf('.')), { file: name, convert: FAKE, ...opts });
  return { records, after: output, r: records[0] || {}, edits: records.filter(x => x.edit).length };
}
const check = (good, label, got) => (good ? ok() : fail(`${label}\n     got: ${JSON.stringify(got)}`));

// =====================================================================
// DETECT — isLikelyXpathLocator: the scanner's pre-filter. [string, match]
// =====================================================================
const DETECT_CASES = [
  ['//android.widget.Button', true],
  ['//androidx.recyclerview.widget.RecyclerView/android.widget.TextView', true],
  ['//com.app.ui.CustomView$Inner', true],
  ['//*[@text="OK"]', true],
  ['//*[@resource-id="com.app:id/login"]', true],
  ['//android.widget.TextView[contains(@text,"Total")]', true],
  ['(//android.widget.Button)[2]', true],
  ['(//*[@text="a)b"])[1]', true],
  ['/hierarchy/android.widget.FrameLayout/android.widget.LinearLayout', true],
  ['/hierarchy', true],
  ['(/hierarchy/android.widget.FrameLayout)[1]', true],
  ['//XCUIElementTypeButton', true], // counted, then skipped as iOS
  ['//div[@id="main"]', true], // web XPaths are the user's call (PLAN.md decision 4)
  // not locators
  ['//cdn.example.com/lib.js', false],
  ['//example.com', false],
  ['// just a comment', false],
  ['//', false],
  ['/hierarchyX/a', false],
  ['/usr/local/bin', false],
  ['//*[@text="a"', false], // unbalanced
  ['https://example.com/a[1]', false],
];

console.log('— DETECT —');
for (const [str, want] of DETECT_CASES) {
  const got = isLikelyXpathLocator(str);
  if (got === want) ok();
  else fail(`DETECT ${str}\n     expected: ${want}\n     got:      ${got}`);
}

// =====================================================================
// CONVERTER — every S case scores CORRECT / CORRECT-SKIP (0 WRONG, 0 GAP),
// plus rows the S cases do not cover. [xpath, expected UiSelector | null
// (skip), warning expected, opts]
// =====================================================================
console.log('— CONVERTER: S cases —');
{
  const { score } = require('./audit/spec/score');
  const { rows, totals } = score();
  for (const r of rows.filter(x => x.verdict === 'WRONG' || x.verdict === 'GAP' || x.verdict === 'DRIFT')) {
    fail(`S ${r.verdict} ${r.c.id} ${r.c.xpath}\n     expected: ${r.c.uiselector || `skip (${r.c.reason})`}\n     got:      ${r.res.status} ${r.res.locator}${r.res.warning ? ` ! ${r.res.warning}` : ''}`);
  }
  if (!totals.WRONG && !totals.GAP && !totals.DRIFT) ok();
}

console.log('— CONVERTER: more rows —');
{
  const U = 'new UiSelector()';
  const R = '\uF8FF'; // a runtime value, as the scanner passes it
  const RT = { placeholders: new Set([R]) };
  const LOOSE = { loose: true };
  const APPIUM3 = { appium3: true };
  const CONVERT_CASES = [
    ['(//*[@text="A"] | //*[@text="B"])[2]', `${U}.textMatches("A|B").instance(1)`],
    ['//*[@text="A"] | //*[@text="B"] | //*[@text="C"]', `${U}.textMatches("A|B|C")`],
    ['//*[@text="A"] | //*[@text="A"]', `${U}.text("A")`],
    ['//*[contains(@text,"a") or starts-with(@text,"b")]', `${U}.textMatches("(?s).*a.*|b.*")`],
    ['//*[ends-with(@text,"a") and contains(@text,"b")]', String.raw`${U}.textMatches("(?s)(?=.*a\z)(?=.*b).*")`],
    ['//*[@text="ab" and (starts-with(@text,"a") or ends-with(@text,"b"))]', String.raw`${U}.textMatches("(?s)(?=(?:a.*|.*b)\z)ab")`],
    ['//*[@resource-id="id/x" and @text="y"]', `${U}.resourceId("id/x").text("y")`],
    ['//*[@clickable=false()]', `${U}.clickable(false)`],
    ['//*[not(@checked="false")]', `${U}.checked(true)`],
    ['//*["OK"=@text]', `${U}.text("OK")`],
    ['//android.widget.Button[@class="android.widget.Button"]', `${U}.className("android.widget.Button")`],
    ['//*[@class="android.widget.Button"][@text="OK"]', `${U}.className("android.widget.Button").text("OK")`],
    ['//*[fn:contains(@text,"a")]', `${U}.textMatches("(?s).*a.*")`],
    ['//*[matches(@resource-id,"^id/x$")]', `${U}.resourceIdMatches("(?d)id/x\\n?")`],
    [`//*[matches(@text,'say \\"hi\\"')]`, String.raw`${U}.textMatches("(?d)(?s:.*)(?-s:say \x22hi\x22)(?s:.*)")`],
    ['//*[@text="a"]//*[@text="b"]//*[@text="c"]', `${U}.text("a").childSelector(${U}.text("b").childSelector(${U}.text("c")))`, true],
    ['//*[@content-desc=("a","")]', `${U}.descriptionMatches("a|")`],
    ['//*[@text="Ünïcödé 😀"]', `${U}.text("Ünïcödé 😀")`],
    ['//*[@index=3][@enabled="true"]', `${U}.index(3).enabled(true)`],
    ['//*[self::android.widget.Button][@text="OK"]', `${U}.className("android.widget.Button").text("OK")`],
    [`//*[@text="Hi ${R}"]`, `${U}.text("Hi ${R}")`, true, RT],
    [`//*[contains(@text,"${R}")]`, String.raw`${U}.textMatches("(?s).*\Q${R}\E.*")`, true, RT],
    [`//*[@text="${R}"]`, `${U}.text("${R}")`, false], // without opts it is an ordinary character
    // (//A//B)[1]: instance(0) outside keeps findElements at one element (SEL-14, SRV-35)
    ['(//*[@text="a"]//*[@text="b"])[1]', `${U}.text("a").instance(0).childSelector(${U}.text("b").instance(0))`],
    ['(//*[@text="a"]/descendant::*[@text="b"])[position()=1]', `${U}.text("a").instance(0).childSelector(${U}.text("b").instance(0))`],
    // existence tests (SRV-04, SRV-05, SRV-07, SRV-09, SRV-10)
    ['//*[@text]', U],
    ['//*[@text][@checked][@index]', U],
    ['//*[@package]', `${U}.packageNameMatches("(?s).*")`],
    ['//*[@resource-id and @resource-id="id/x"]', `${U}.resourceId("id/x")`],
    ['//*[@text!="" and contains(@text,"a")]', `${U}.textMatches("(?s).*a.*")`],
    ['//*[@text!="" and @clickable="true"]', `${U}.textMatches("(?s).+").clickable(true)`, true],
    ['//*[@content-desc!="" and @content-desc="x"]', `${U}.description("x")`],
    // runtime values outside a literal
    [`//${R}`, `${U}.className("${R}")`, true, RT],
    [`//${R}[@text="OK"]`, `${U}.className("${R}").text("OK")`, true, RT],
    [`//*[@index='${R}']`, `${U}.index(${R})`, true, RT],
    [`(//*[@text="a"])[${R}]`, `${U}.text("a").instance()`, true, { placeholders: new Set([R]), decrement: new Map([[R, '']]) }],
    // skipped
    ['//XCUIElementTypeButton', null],
    ['//*[@text="a"]//*[@text="b"] | //*[@text="c"]', null],
    ['(//*[@text="a"]//*[@text="b"])[2]', null],
    ['(//*[@text="a"])[2]//*[@text="b"]', null],
    [`(//*[@text="a"])[${R}]`, null, false, RT], // no decrement for this hole: the string syntax cannot compute it
    [`//*[@text="a"][${R}]`, null, false, RT],
    [`//*[@${R}="a"]`, null, false, RT],
    [`//*[@${R}]`, null, false, RT],
    [`//a${R}`, null, false, RT],
    ['//*[@text or @content-desc="a"]', null],
    ['//*[@content-desc or @content-desc="a"]', null],
    ['//*[@bounds]', null],
    ['//*[@text!="" and @text="a"]', `${U}.text("a")`],
    ['((//*[@text="a"])[1])[1]', null],
    ['(//*[@text="a"])[0]', null],
    ['(//*[@text="a"])[1.5]', null],
    ['//android.widget.Button[@class="android.widget.Text"]', null],
    ['//*[@checked="true"][@checked="false"]', null],
    ['//*[@text="OK" and not(@text="OK")]', null],
    ['//*[matches(@text,"(a")]', null],
    ['//*[matches(@text,"(a)\\1")]', null],
    ['//*[matches(@text,"a","x")]', null],
    ['//*[matches(@text,"a") and contains(@text,"b")]', null],
    ['//*[lower-case(@text)="OK"]', null],
    ['//*[lower-case(@text)="ok" and @text="ok"]', null],
    ['//*[starts-with(@content-desc,"")]', U],
    ['//*[@package=""]', null],
    ['//*[@index=-1]', null],
    ['//*[@text=$x]', null],
    ['//*[@text="a"]/following::*', null],
    ['//*[@text="a" or @text="b" or @checked="true"]', null],
    ['//@text', null],
    ['/android.widget.Button', null],
    ['./android.widget.Button', null],
    ['android.widget.Button', null],
    ['//node()', null],
    ['//*[.="a"]', null],
    ['//*[self::android.widget.Button or self::android.view.View]', String.raw`${U}.classNameMatches("android\.widget\.Button|android\.view\.View")`, true],
    ['//*[@text="a"] | //*[@text="b"][@checked="true"]', null],
    ['//*[count(*)=2]', null],
    ['//*[@text < "b"]', null],
    ['//*[1 + 1]', null],
    ['//*[substring(@text,string-length(@text)-1)="a"]', null],
    ['//*[', null],
    ['', null],
    ['//*[@text="a"]]', null],
    [`//*[matches(@text,"${R}")]`, null, false, RT],
    // a test on an attribute the page source never writes drops out only from a union or an or
    ['//*[@id="a"]', null],
    ['//*[not(@id="a")]', null],
    ['//*[matches(@id,"x")]', null],
    ['//*[contains(@id,"")]', U],
    ['(//*[@id="a"])[1] | //*[@text="b"]', `${U}.text("b")`],
    ['//android.view.View[@id="a"] | //*[@text="b"]', `${U}.text("b")`],
    ['//*[@id="a" or @text]', U],
    ['//*[@label="a"] | //*[@id="b"]', null],
    // if / some / variables
    ['//*[$x]', null],
    ['//*[if (1) then true() else false()]', null],
    ['//*[if (@checked="true") then true() else true()]', null],
    ['//*[some $t in @text satisfies ../*[@text=$t]]', null],
    ['//*[some $t in @text, $u in @content-desc satisfies $t=$u]', null],
    // string functions
    ['//*[translate(@text,"a","b")="a"]', null],
    ['//*[string-length(@text)=1.5]', null],
    ['//*[string-length(@text)="5"]', null],
    ['//*[contains(normalize-space(@text),"a")]', null],
    ['//*[normalize-space(@text)="50.0"]', null],
    ['//*[normalize-space(@content-desc)="a b"]', `${U}.descriptionMatches("[ \\t\\n\\r]*a[ \\t\\n\\r]+b[ \\t\\n\\r]*")`],
    ['//*[string-length(@content-desc)=5]', `${U}.descriptionMatches("[\\s\\S]{5}")`],
    // matches(): only ^X$ with no | outside a group and no m flag drops the wrapper
    ['//*[matches(@text,"^ab$")]', `${U}.textMatches("(?d)ab\\n?")`],
    ['//*[matches(@text,"^a.b$","s")]', `${U}.textMatches("(?d)(?s:a.b)\\n?")`],
    ['//*[matches(@text,"^(a|b)$")]', `${U}.textMatches("(?d)(a|b)\\n?")`],
    ['//*[matches(@text,"^[.]x$")]', `${U}.textMatches("(?d)[.]x\\n?")`],
    ['//*[matches(@text,"^a|b$")]', `${U}.textMatches("(?d)(?s:.*)(?-s:^a|b$)(?s:.*)")`],
    ['//*[matches(@text,"^a$","m")]', `${U}.textMatches("(?d)(?s:.*)(?m-s:^a$)(?s:.*)")`],
    [String.raw`//*[matches(@text,"^a\$")]`, String.raw`${U}.textMatches("(?d)(?s:.*)(?-s:^a\$)(?s:.*)")`],
    ['//*[matches(@text,"^ab")]', `${U}.textMatches("(?d)(?s:.*)(?-s:^ab)(?s:.*)")`],
    // loose: wider forms, each with a warning; what has no wider form stays as in the default mode
    ['//*[contains(@text,"Total")]', `${U}.textContains("Total")`, true, LOOSE],
    ['//*[starts-with(@content-desc,"Me")]', `${U}.descriptionStartsWith("Me")`, true, LOOSE],
    ['//*[ends-with(@text,"USD")]', `${U}.textMatches("(?s).*USD")`, false, LOOSE],
    ['//*[contains(@resource-id,"ok")]', `${U}.resourceIdMatches("(?s).*ok.*")`, false, LOOSE],
    [`//*[contains(@text,'a"b')]`, `${U}.textMatches("(?s).*a\\x22b.*")`, false, LOOSE],
    ['//*[contains(@text,"a") and contains(@text,"b")]', `${U}.textMatches("(?s)(?=.*a)(?=.*b).*")`, false, LOOSE],
    ['//*[contains(lower-case(@text),"total")]', `${U}.textMatches("(?s)(?i).*total.*")`, true, LOOSE],
    ['//*[contains(@text,"Total")]', `${U}.textMatches("(?s).*Total.*")`],
    ['//A/B', `${U}.className("A").childSelector(${U}.className("B"))`, true, LOOSE],
    ['//A/B/C', `${U}.className("A").childSelector(${U}.className("B").childSelector(${U}.className("C")))`, true, LOOSE],
    ['//A/B[2]', null, false, LOOSE],
    ['/hierarchy/A/B', null, false, LOOSE],
    ['//A/parent::B', null, false, LOOSE],
    ['//*[translate(@text,"ABCDEFGHIJKLMNOPQRSTUVWXYZ","abcdefghijklmnopqrstuvwxyz")="ok"]', `${U}.textMatches("(?i)ok")`, true, LOOSE],
    ['//*[translate(@text,"AB","ab")="ab"]', `${U}.textMatches("[aA][bB]")`, false, LOOSE],
    // class patterns → classNameMatches with a warning; --appium3 skips them, as 1.x did
    ['//*[contains(@class,"Button")]', `${U}.classNameMatches("(?s).*Button.*")`, true],
    ['//*[@class=("a.B","a.C")]', String.raw`${U}.classNameMatches("a\.B|a\.C")`, true],
    ['//a.B[@class=("a.B")]', `${U}.className("a.B")`],
    ['//A[@text="x"] | //B[@text="x"]', `${U}.classNameMatches("A|B").text("x")`, true],
    ['//a.Outer[contains(@class,"Out") or @class="a.B"]', `${U}.className("a.Outer").classNameMatches("(?s).*Out.*|a\\.B")`, true],
    [`//*[contains(@class,"${R}")]`, String.raw`${U}.classNameMatches("(?s).*\Q${R}\E.*")`, true, RT],
    [`//${R}[contains(@class,"x")]`, `${U}.className("${R}").classNameMatches("(?s).*x.*")`, true, RT],
    ['//*[contains(@class,"Button")]', null, false, APPIUM3],
    ['//*[starts-with(@class,"a")]', null, false, APPIUM3],
    ['//*[matches(@class,"a")]', null, false, APPIUM3],
    ['//*[@class="a" or @class="b"]', null, false, APPIUM3],
    ['//*[self::a or self::b]', null, false, APPIUM3],
    ['//A | //B', null, false, APPIUM3],
    ['//*[@class="a.B"]', `${U}.className("a.B")`, false, APPIUM3],
    ['//a.B | //a.B', `${U}.className("a.B")`, false, APPIUM3],
    // still skipped: an element name that fails the @class test (a web XPath), other functions on @class
    ['//div[contains(@class,"x")]', null],
    ['//*[contains(@class,"btn-primary")]', null],
    ['//*[@class="a b" or @class="c d"]', null],
    ['//a.B[translate(@text,"AB","ab")="ab"] | //a.C[translate(@text,"XY","ab")="ab"]', null],
    [`//*[@class="a.${R}"][contains(@class,"Button")]`, `${U}.className("a.${R}").classNameMatches("(?s).*Button.*")`, true, RT],
    ['//*[@class]', null],
    ['//*[normalize-space(@class)="a"]', null],
    ['//*[not(contains(@class,"a"))]', null],
    ['//A[@text="x"] | //B[@text="y"]', null],
    ['//*[self::XCUIElementTypeButton or self::XCUIElementTypeLink]', null],
    ['//*[contains(@class,"XCUIElementType")]', null],
  ];
  for (const [xpath, want, warn, opts] of CONVERT_CASES) {
    const res = attempt(xpath, opts);
    const good = want === null
      ? !res.locator && res.reason.message
      : res.locator === want && res.status === (warn ? 'close' : 'exact');
    if (good && !checkResult(res).length) ok();
    else fail(`CONVERT ${xpath}\n     expected: ${want === null ? 'none' : want}${warn ? ' (close)' : ''}\n     got:      ${JSON.stringify(res)}`);
  }
  // iOS element types are their own status
  check(convert('//XCUIElementTypeButton').reason?.code === 'other-platform', 'CONVERT XCUIElementType', convert('//XCUIElementTypeButton'));
  // convert(): the exact form when there is one, else the loose one as close; `findElement` is about the first element
  // [xpath, status, findElement | reason code, locator, opts]
  const CONVERT_API = [
    ['//*[contains(@text,"Total")]', 'exact', true, `${U}.textMatches("(?s).*Total.*")`],
    ['//A/B', 'close', false, `${U}.className("A").childSelector(${U}.className("B"))`],
    ['//A//B', 'close', true, `${U}.className("A").childSelector(${U}.className("B"))`],
    ['//*[contains(@class,"Button")]', 'close', true, `${U}.classNameMatches("(?s).*Button.*")`],
    ['//*[contains(@class,"Button")]', 'unsupported', 'no-equivalent', undefined, APPIUM3],
    ['//android.view.View//B', 'close', false, `${U}.className("android.view.View").childSelector(${U}.className("B"))`],
    ['//A/B[2]', 'unsupported', 'no-equivalent'],
    ['//*[', 'unsupported', 'invalid-xpath'],
  ];
  for (const [xpath, status, detail, locator, opts] of CONVERT_API) {
    const res = convert(xpath, opts);
    check(res.status === status && (res.locator ? res.findElement : res.reason.code) === detail && res.locator === locator && !checkResult(res).length, `convert(${xpath})`, res);
  }
  // a skip with a manual rewrite carries it as hint; web / iOS attributes get their own reason
  const HINT_CASES = [
    ['//android.widget.ListView/android.widget.TextView', /^A\.childSelector\(B\)/],
    ['//android.widget.Button[2]', /^\(\/\/X\)\[n\]/],
    ['/hierarchy/android.widget.FrameLayout', /resource-id, text or content-desc/],
    ['//*[@text="a"]/..', /fromParent/],
    ['//*[@text="a"]/following-sibling::*', /fromParent/],
    ['//*[@text="a" or @content-desc="b"]', /one lookup per side/],
    ['//*[text()="a"]', /@text instead of text\(\)/],
    ['//*[@resourceId="x"]', /@resource-id/],
    ['(//*[@text="a"]//*[@text="b"])[2]', /counts within one A/],
    ['//*[@text="a"][@checked="TRUE"]', null],
  ];
  for (const [xpath, want] of HINT_CASES) {
    const res = attempt(xpath);
    if (!res.locator && (want ? want.test(res.hint || '') : !res.hint)) ok();
    else fail(`HINT ${xpath}: expected ${want || 'no hint'}, got ${res.status} ${res.hint}`);
  }
  for (const attr of ['label', 'value', 'id', 'data-testid', 'aria-label']) {
    const res = convert(`//*[@${attr}="a"]`);
    if (res.reason.message === `${attr} is a web or iOS attribute: the Android page source has no ${attr}`) ok();
    else fail(`WEB/IOS @${attr}: got ${res.reason.message}`);
  }
  {
    const { r } = scan('a.ts', "const e = $('//android.widget.Button[2]');", { convert: undefined });
    check(/^\(\/\/X\)\[n\]/.test(r.hint || ''), 'HINT in the scan record', r);
  }
}

// =====================================================================
// REGEX — can a Java regex match ""? (lib/regex.js, for matches(), XP-03)
// [pattern, true | false | 'throws']
// =====================================================================
console.log('— REGEX —');
{
  const { matchesEmpty } = require('./lib/regex');
  const REGEX_CASES = [
    ['a*', true], ['a+', false], ['a?b', false], ['^$', true], ['(?:a|)', true], ['a|b*', true],
    ['[a-z&&[^aeiou]]+', false], ['[]a]', false], ['[^]]*', true], [String.raw`\Qab\E`, false], [String.raw`\Q\E`, true],
    ['a{0,2}', true], ['a{2}', false], ['(?i)', true], ['(?=a)', true], ['(?<!a)b', false], [String.raw`\d+`, false],
    [String.raw`\b`, true], [String.raw`\p{Lu}+`, false], [String.raw`\x41`, false], ['(?<name>a)?', true], ['a*+', true], ['a+?', false],
    ['(a', 'throws'], ['a)', 'throws'], [String.raw`(a)\1`, 'throws'], ['*a', 'throws'], ['[a', 'throws'], ['a**', 'throws'],
  ];
  for (const [pattern, want] of REGEX_CASES) {
    let got;
    try { got = matchesEmpty(pattern); } catch { got = 'throws'; }
    if (got === want) ok();
    else fail(`REGEX ${pattern}: expected ${want}, got ${got}`);
  }
}

// =====================================================================
// LITERAL — source literal ↔ runtime value, per language and quote kind
// (lib/literal.js). [ext, quote, prefix, raw, value with ‹…› for runtime
// parts | null (not read)]; every row that reads must also write back to raw.
// =====================================================================
console.log('— LITERAL —');
{
  const { literalKind, decodeLiteral, encodeLiteral } = require('./lib/literal');
  const LITERAL_CASES = [
    ['.java', '"', '', String.raw`//*[@text=\"OK\"]`, '//*[@text="OK"]'],
    ['.java', '"', '', String.raw`//*[@text='C:\\Temp']`, String.raw`//*[@text='C:\Temp']`],
    ['.java', '"', '', String.raw`//*[@text='%s']`, "//*[@text='‹%s›']"],
    ['.java', '"', '', String.raw`//*[@text='\u00e9']`, "//*[@text='é']", false],
    ['.java', '"', '', String.raw`//*[@text='\d']`, null],
    ['.java', '"', '', String.raw`//*[@text='\uf8ff%s']`, "//*[@text='\uf8ff‹%s›']", false], // a placeholder never reuses an escaped character
    ['.java', '"', '', String.raw`//*[@text='\uE163']`, "//*[@text='\uE163']"], // written back as an escape
    ['.kt', '"', '', "//*[@text='$name']", "//*[@text='‹$name›']"],
    ['.kt', '"', '', "//*[@text='${user.name}']", "//*[@text='‹${user.name}›']"],
    ['.kt', '"', '', String.raw`//*[@text='\$5']`, "//*[@text='$5']"],
    ['.js', '`', '', '//*[@text="${x}"]', '//*[@text="‹${x}›"]'],
    ['.js', "'", '', '//*[@text="${x}"]', '//*[@text="${x}"]'],
    ['.js', '`', '', String.raw`//*[@text="\${x}"]`, '//*[@text="${x}"]', false],
    ['.py', "'", '', '//*[@text="%s"]', '//*[@text="‹%s›"]'],
    ['.py', "'", 'f', '//*[@text="{name}"] or {{x}}', '//*[@text="‹{name}›"] or {x}'],
    ['.py', "'", 'r', String.raw`//*[@text="a\b"]`, String.raw`//*[@text="a\b"]`],
    ['.cs', '"', '', "//*[@text='{0}']", "//*[@text='‹{0}›']"],
    ['.cs', '"', '$', "//*[@text='{name}']", "//*[@text='‹{name}›']"],
    ['.cs', '"', '@', '//*[@text=""OK""]', '//*[@text="OK"]'],
    ['.rb', '"', '', "//*[@text='#{name}']", "//*[@text='‹#{name}›']"],
    ['.rb', "'", '', String.raw`//*[@text=\'a\']`, "//*[@text='a']"],
    ['.json', '"', '', String.raw`//*[@text=\"a\/b\"]`, '//*[@text="a/b"]', false],
    ['.yaml', '"', '', String.raw`//*[@text=\"a\"]`, String.raw`//*[@text=\"a\"]`, false], // data files are never written
  ];
  for (const [ext, quote, prefix, raw, want, roundTrip = true] of LITERAL_CASES) {
    const kind = literalKind(ext, quote, prefix);
    const res = decodeLiteral(raw, kind, quote);
    const shown = res && [...res.value].map(ch => (res.placeholders.has(ch) ? `‹${res.placeholders.get(ch)}›` : ch)).join('');
    const back = res && encodeLiteral(res.value, kind, quote, res.placeholders);
    if (want === null ? res === null : shown === want && (!roundTrip || back === raw)) ok();
    else fail(`LITERAL ${ext} ${prefix}${quote}${raw}${quote}\n     expected: ${want}\n     got:      ${shown}  (written back: ${back})`);
  }
  // A UiSelector with \x5c and quotes written into each kind.
  const OUT_RX = String.raw`new UiSelector().textMatches("C:\x5cTemp")`;
  const ENCODE_CASES = [
    ['.java', '"', '', String.raw`new UiSelector().textMatches(\"C:\\x5cTemp\")`],
    ['.js', "'", '', String.raw`new UiSelector().textMatches("C:\\x5cTemp")`],
    ['.py', "'", 'r', String.raw`new UiSelector().textMatches("C:\x5cTemp")`],
    ['.py', '"', 'r', null], // a raw string cannot hold its own quote
    ['.cs', '"', '@', String.raw`new UiSelector().textMatches(""C:\x5cTemp"")`],
    ['.kt', '"', '', String.raw`new UiSelector().textMatches(\"C:\\x5cTemp\")`],
  ];
  for (const [ext, quote, prefix, want] of ENCODE_CASES) {
    const got = encodeLiteral(OUT_RX, literalKind(ext, quote, prefix), quote, new Map());
    if (got === want) ok();
    else fail(`ENCODE ${ext} ${prefix}${quote}: expected ${want}, got ${got}`);
  }
}

// =====================================================================
// UISELECTOR PARSER — the server's literal rules (reference SRV-20..SRV-24).
// [string, ok, calls (name=value pairs) when ok]
// =====================================================================
const { parseUiSelector } = require('./lib/uiselector');
const PARSE_CASES = [
  ['new UiSelector()', true, []],
  ['new UiSelector().text("OK")', true, [['text', 'OK']]],
  ['new UiSelector().className("a.B").checked(false).index(2).instance(0)', true,
    [['className', 'a.B'], ['checked', false], ['index', 2], ['instance', 0]]],
  ['new UiSelector().text("a\\"b")', true, [['text', 'a"b']]], // \" → "
  ['new UiSelector().text("a\\\\b")', true, [['text', 'a\\\\b']]], // a backslash stays as written
  ['new UiSelector().textMatches("a\\x22b")', true, [['textMatches', 'a\\x22b']]],
  ['new UiSelector().text("f(x);")', true, [['text', 'f(x);']]], // ( ) ; inside a literal
  ['new UiSelector().text("a\nb")', true, [['text', 'a\nb']]],
  ['new UiSelector().className("L").childSelector(new UiSelector().text("x"))', true,
    [['className', 'L'], ['childSelector', '[text=x]']]],
  // rejected
  ['new UiSelector().text("a\\")', false], // a trailing backslash escapes the closing quote
  ['new UiSelector().text(OK)', false],
  ['new UiSelector().checked("true")', false],
  ['new UiSelector().index(x)', false],
  ['new UiSelector().foo("x")', false],
  ['new UiSelector().text("a");new UiSelector().text("b")', false], // one statement only
  ['UiSelector().text("a")', false],
  ['new UiSelector().text("a"', false],
];

console.log('— UISELECTOR PARSER —');
for (const [str, wantOk, wantCalls] of PARSE_CASES) {
  const res = parseUiSelector(str);
  const show = calls => calls.map(c => [c.name, c.value && c.value.calls ? `[${c.value.calls.map(s => `${s.name}=${s.value}`).join(',')}]` : c.value]);
  const got = res.ok ? JSON.stringify(show(res.selector.calls)) : null;
  if (res.ok === wantOk && (!wantOk || got === JSON.stringify(wantCalls))) ok();
  else fail(`PARSE ${JSON.stringify(str)}\n     expected: ${wantOk ? JSON.stringify(wantCalls) : 'rejected'}\n     got:      ${res.ok ? got : `rejected (${res.error})`}`);
}

// =====================================================================
// SPEC CHECK — audit/spec/check.js must pass on the real cases and catch
// broken ones. Mutates the shared CASES array and restores it.
// =====================================================================
console.log('— SPEC CHECK —');
{
  const spec = require('./audit/spec/cases');
  const { check } = require('./audit/spec/check');
  const real = spec.CASES.slice();
  const withCases = (cases, fn) => {
    spec.CASES.splice(0, spec.CASES.length, ...cases);
    try { return fn(check().problems); } finally { spec.CASES.splice(0, spec.CASES.length, ...real); }
  };

  withCases(real, problems => (problems.length === 0 ? ok() : fail(`spec check on the real cases: ${problems.join('; ')}`)));

  const mutations = [
    ['an uncited reference row', real.filter(c => c.id !== 'P03'), /SRV-13 .* not cited/],
    ['an unknown method', [...real, { ...real[0], id: 'Z01', uiselector: 'new UiSelector().textContainz("x")' }], /Z01 .*unknown method/],
    ['a duplicate id', [...real, { ...real[1] }], /A02 .*duplicate id/],
    ['an unknown ref', [...real, { id: 'Z02', xpath: '//x', expect: 'exact', uiselector: 'new UiSelector()', refs: ['SEL-99'] }], /Z02 .*unknown ref SEL-99/],
    ['a close case without a warning', [...real, { id: 'Z03', xpath: '//x', expect: 'close', uiselector: 'new UiSelector()', refs: ['SEL-01'] }], /Z03 .*without a warning/],
    ['an unsupported case without a reason', [...real, { id: 'Z04', xpath: '//x', expect: 'unsupported', refs: ['SEL-01'] }], /Z04 .*without a reason/],
    ['an unclosed literal', [...real, { id: 'Z05', xpath: '//x', expect: 'exact', uiselector: 'new UiSelector().text("a\\")', refs: ['SEL-01'] }], /Z05 .*never closed/],
  ];
  for (const [label, cases, want] of mutations) {
    withCases(cases, problems => (problems.some(p => want.test(p)) ? ok() : fail(`spec check missed ${label}: ${JSON.stringify(problems)}`)));
  }
}

// =====================================================================
// SCANNER — walkDir, scanText, scanPath.
// =====================================================================
console.log('— SCANNER: walkDir —');
{
  const root = makeTempRoot('uisel-walk-');
  try {
    mkdirSync(join(root, 'src', 'pages'), { recursive: true });
    mkdirSync(join(root, 'node_modules', 'pkg'), { recursive: true });
    mkdirSync(join(root, '.gradle'));
    writeFileSync(join(root, 'src', 'a.js'), '// a');
    writeFileSync(join(root, 'src', 'pages', 'b.kt'), '// b');
    writeFileSync(join(root, 'node_modules', 'pkg', 'c.js'), '// ignored');
    writeFileSync(join(root, '.gradle', 'd.kts'), '// ignored');

    const visited = [];
    walkDir(root, p => visited.push(p.slice(root.length + 1).replace(/\\/g, '/')));
    const expected = ['src/a.js', 'src/pages/b.kt'];
    if (JSON.stringify(visited.sort()) === JSON.stringify(expected)) ok();
    else fail(`walkDir: expected ${JSON.stringify(expected)}, got ${JSON.stringify(visited)}`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

// An unreadable folder is reported through onError and the walk goes on.
// chmod has no effect for root or on Windows, so the check runs only where
// the folder really is unreadable.
{
  const root = makeTempRoot('uisel-walk-err-');
  try {
    mkdirSync(join(root, 'locked'));
    writeFileSync(join(root, 'a.js'), '// a');
    chmodSync(join(root, 'locked'), 0o000);
    let locked = true;
    try { readdirSync(join(root, 'locked')); locked = false; } catch {}
    if (locked) {
      const visited = [];
      const errors = [];
      walkDir(root, p => visited.push(p), (path, error) => errors.push({ path, error }));
      if (visited.length === 1 && errors.length === 1 && errors[0].path === join(root, 'locked')
        && errors[0].error.startsWith('cannot read directory')) ok();
      else fail(`walkDir onError: visited ${JSON.stringify(visited)}, errors ${JSON.stringify(errors)}`);
    }
  } finally {
    try { chmodSync(join(root, 'locked'), 0o755); } catch {}
    rmSync(root, { recursive: true, force: true });
  }
}

console.log('— SCANNER: scanText —');
{
  // --appium3 and the strategy marker reach the converter
  const seen = [];
  scan('a.py', `e = d.find_element(By.XPATH, '//android.widget.Button')\n`, { appium3: true, convert: (x, o) => { seen.push(o.appium3, o.marker); return FAKE(x); } });
  check(seen.join() === 'true,By.XPATH', 'converter options', seen);
}
{
  // by default a close conversion is reported with its UiSelector, not written; --loose writes it too
  const source = `const a = '(//android.widget.Button)[2]';\nconst b = '//android.widget.Button';\n`;
  const strict = scan('a.js', source), loose = scan('a.js', source, { loose: true });
  check(strict.edits === 1 && strict.after.includes(`'(//android.widget.Button)[2]'`) && !strict.after.includes(`'//android.widget.Button'`)
    && strict.r.status === 'close' && strict.r.blocked.code === 'needs-loose' && strict.r.locator === OUT && strict.r.warnings[0] === 'close form'
    && strict.records[1].line === 2, 'default: exact only', strict);
  check(loose.edits === 2 && loose.r.edit.string === `'android=${OUT}'` && loose.r.locator === OUT && !loose.r.edit.call, '--loose', loose);
}
{
  // needs-loose only when nothing else blocks the record
  for (const [name, source, code] of [
    ['A.java', 'String s = "(//android.widget.Button)[2]";', 'no-call'],
    ['a.json', '{ "s": "(//android.widget.Button)[2]" }', 'no-call'],
    ['A.java', '@FindBy(xpath = "(//android.widget.Button)[2]")\nWebElement e;', 'call-not-supported'],
    ['a.php', "$driver->findElement(WebDriverBy::xpath('(//android.widget.Button)[2]'));", 'client-not-supported'],
    ['A.java', 'driver.findElement(By.xpath("(//android.widget.Button)[2]"));', 'needs-loose'],
  ]) {
    for (const loose of [false, true]) {
      const { r, after } = scan(name, source, { loose });
      check(code === 'needs-loose' && loose ? r.edit : r.blocked?.code === code && after === source, `blocked ${code}, loose ${loose}: ${source}`, r);
    }
  }
}
{
  // `close` depends on the call: //A//B gives the right first element. [file, before the string, after it, exact, call]
  const X = '//android.widget.ListView//android.widget.TextView';
  const CALL_CASES = [
    ['A.java', 'driver.findElement(AppiumBy.xpath(', '));', true, 'findElement'],
    ['A.java', 'driver.findElements(AppiumBy.xpath(', '));', false, 'findElements'],
    ['A.java', 'getDriver().findElement(By.xpath(', '));', true, 'findElement'],
    ['A.java', 'this.driver\n  .findElement(\n    By.xpath(', '));', true, 'findElement'],
    ['A.java', 'WebElement e = findElement(By.xpath(', '));', true, 'findElement'],
    ['A.java', 'row.findElement(By.xpath(', '));', false, 'findElement'], // can be an element
    ['A.java', 'driver.findElement(By.id("a")).findElement(By.xpath(', '));', false, 'findElement'],
    ['A.java', 'wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath(', ')));', true, 'visibilityOfElementLocated'],
    ['A.java', 'wait.until(ExpectedConditions.numberOfElementsToBe(By.xpath(', '), 2));', false, 'numberOfElementsToBe'],
    ['A.java', 'By row = AppiumBy.xpath(', ');', false],
    ['A.java', 'click(AppiumBy.xpath(', '));', false],
    ['A.java', '@AndroidFindBy(xpath = ', ')\nprivate WebElement e;', true, 'findElement'],
    ['A.java', '@AndroidFindBy(xpath = ', ')\n@iOSXCUITFindBy(accessibility = "a(b")\nprivate WebElement e;', true, 'findElement'],
    ['A.java', '@AndroidFindBy(xpath = ', ')\nprivate List<WebElement> e;', false, 'findElements'],
    ['A.java', '@AndroidFindBy(id = "a")\n@AndroidFindBy(xpath = ', ')\nWebElement e;', false, 'findElement'],
    ['A.java', 'class Row extends Widget {\n@AndroidFindBy(xpath = ', ')\nWebElement e; }', false, 'findElement'],
    ['A.java', '@AndroidFindBys({@AndroidBy(xpath = ', ')})\nWebElement e;', false],
    ['A.kt', '@AndroidFindBy(xpath = ', ')\nlateinit var e: WebElement', true, 'findElement'],
    ['A.kt', '@AndroidFindBy(xpath = ', ')\nlateinit var e: MutableList<WebElement>', false, 'findElements'],
    ['a.py', 'self.driver.find_element(by=AppiumBy.XPATH, value=', ')', true, 'find_element'],
    ['a.py', 'driver.find_elements(AppiumBy.XPATH, ', ')', false, 'find_elements'],
    ['a.py', 'wait.until(EC.presence_of_element_located((AppiumBy.XPATH, ', ')))', true, 'presence_of_element_located'],
    ['a.py', 'LIST = (AppiumBy.XPATH, ', ')', false],
    ['a.rb', 'driver.find_element :xpath, ', '', true, 'find_element'],
    ['A.cs', 'driver.FindElement(MobileBy.XPath(', '));', true, 'FindElement'],
    ['a.ts', 'await $(', ').click();', true, '$'],
    ['a.ts', 'await browser.$(', ').click();', true, '$'],
    ['a.ts', 'await $$(', ').length;', false, '$$'],
    ['a.ts', 'const list = ', ';', false],
  ];
  for (const [name, head, tail, exact, call] of CALL_CASES) {
    const source = `${head}"${X}"${tail}`;
    const { r, after } = scan(name, source, { convert: undefined });
    check(r.status === (exact ? 'exact' : 'close') && r.call === call && (exact ? r.edit && after !== source : r.blocked.code === 'needs-loose' && after === source),
      `call (${name}) ${source}`, r);
  }
  // a warning that concerns the first element too stays in every call
  const { r } = scan('a.ts', "$('//android.view.View//android.widget.TextView')", { convert: undefined });
  check(r.status === 'close' && r.warnings.length === 2, 'close in $()', r);
}
{
  // write mode, per quote kind: the UiSelector's `"` is escaped only where the
  // string itself is double-quoted. A JS/TS string with no strategy call is a
  // WebdriverIO selector (android=…).
  const cases = [
    ['a.js', `const loc = '//android.widget.Button[@text="OK"]';`, `const loc = 'android=${OUT}';`],
    ['a.js', 'const loc = `//android.widget.Button[@text="OK"]`;', `const loc = \`android=${OUT}\`;`],
    ['a.js', `const loc = "//android.widget.Button[@text='OK']";`, `const loc = "android=${OUT.replace(/"/g, '\\"')}";`],
    ['A.java', `e = driver.findElement(AppiumBy.xpath("//android.widget.Button[@text='OK']"));`, `e = driver.findElement(AppiumBy.androidUIAutomator("${OUT.replace(/"/g, '\\"')}"));`],
  ];
  for (const [name, source, expected] of cases) {
    const { after, edits } = scan(name, source);
    if (after === expected && edits === 1) ok();
    else fail(`write (${name})\n     expected: ${expected}\n     got:      ${after}`);
  }
}

{
  // A JS/TS string joined with other text elsewhere in the file is a base path,
  // not a whole selector: left alone. [source, converted]
  const L = `'//android.widget.ListView'`;
  const cases = [
    [`const LIST = ${L};\nconst ROW = LIST + '[@text="a"]';`, false],
    [`const LIST = ${L};\nconst ROW = \`\${LIST}/android.widget.TextView\`;`, false],
    [`class P {\n  list = ${L};\n  row() { return $(this.list + '/android.widget.TextView'); }\n}`, false],
    [`const sel = { list: ${L} };\nconst row = \`\${sel.list}/android.widget.TextView\`;`, false],
    [`export const LIST: string = ${L};\nconst ROW = 'x' + LIST;`, false],
    // used whole, or only a name that contains it is joined
    [`const LIST = ${L};\nconst el = $(LIST);`, true],
    [`const LIST = ${L};\nconst t = LIST_TITLE + 'x';`, true],
  ];
  for (const [source, converted] of cases) {
    const { after, r } = scan('a.ts', source);
    check(converted ? r.edit : after === source && r.blocked?.code === 'no-call' && /base path/.test(r.blocked.message), `joined JS constant ${source}`, r);
  }
}

{
  // the real converter: no UiSelector keeps the file and records the reason
  const source = `const loc = '//android.widget.Button[2]';`;
  const { after, r } = scan('a.js', source, { convert: undefined });
  check(after === source && r.status === 'unsupported' && r.reason.message === 'a position among siblings has no UiSelector form', 'unsupported via scanner', r);
}

{
  // no strategy call outside JS/TS, and data files: untouched, reported with the UiSelector
  for (const [name, source] of [
    ['A.java', `String loc = "//android.widget.Button[@text='OK']";`],
    ['a.json', `{ "login": "//android.widget.Button[@text='OK']" }`],
    ['a.yaml', `login: "//android.widget.Button[@text='OK']"`],
  ]) {
    const { after, r } = scan(name, source);
    check(after === source && r.status === 'exact' && r.blocked.code === 'no-call' && r.locator === OUT, `no call (${name})`, r);
  }
}

{
  // absolute paths are captured; a URL is not a locator
  const { records } = scan('a.js', "const b = '/hierarchy/android.widget.FrameLayout/android.widget.Button';\nconst u = '//cdn.example.com/lib.js';");
  check(records.length === 1 && records[0].edit, 'absolute path and URL', records);
}

{
  // iOS: an `ios:` key or an XCUIElementType step is ignored; `android:` and unkeyed strings convert
  const statuses = (...lines) => scan('a.js', lines.join('\n')).records.map(r => r.status).join();
  const pair = statuses(
    `const p = { ios: '//XCUIElementTypeButton[@name="OK"]', android: '//android.widget.Button[@text="OK"]' };`,
    `const q = '//XCUIElementTypeStaticText[@label="Hi"]';`,
    `const r = '//*[@text="Hi"]';`);
  check(pair === 'ignored,exact,ignored,exact', 'ios', pair);
  // `ios:` inside a ternary and on the previous line; `android:` on the same line is not affected
  const ternary = statuses(
    `const loc = {`,
    `  ios: single ? someCode : '//*[@name="OK"]',`,
    `  android: '//*[@text="OK"]',`,
    `  other: {`,
    `    ios:`,
    `      '//*[@name="Hello"]',`,
    `  },`,
    `};`);
  check(ternary === 'ignored,exact,ignored', 'ios ternary / previous line', ternary);
  // 'XCUIElementType' inside a quoted value is text, not an iOS step
  const value = statuses(`const loc = '//*[@text="XCUIElementTypeButton docs"]';`);
  check(value === 'exact', 'ios text in value', value);
}

{
  // a multi-line template literal is matched
  const { records } = scan('a.js', 'const loc = `//android.widget.TextView\n  [@text="hello"]`;');
  check(records.length === 1, 'multiline', records);
}

// =====================================================================
// SCANNER: explicit XPath strategies (carried over from xpath-to-class-chain,
// RC-S1, RC-S2): the call is rewritten together with the string, or the
// string is left alone when the client has no UiAutomator strategy.
// =====================================================================
console.log('— SCANNER: xpath strategies —');
{
  const DQ = `//android.widget.Button[@text='OK']`; // for double-quoted strings
  const SQ = `//android.widget.Button[@text="OK"]`; // for single-quoted strings
  const OUT_DQ = OUT.replace(/"/g, '\\"');
  // The string rewritten, and the strategy text `from` → `to` (null: the
  // client has no UiAutomator strategy, so the file stays as it is).
  // [file, source, marker shown in the report, from, to]
  const XPATH_STRATEGY_CASES = [
    // Java
    ['A.java', `e = driver.findElement(AppiumBy.xpath("${DQ}"));`, 'AppiumBy.xpath(', 'AppiumBy.xpath(', 'AppiumBy.androidUIAutomator('],
    ['A.java', `e = driver.findElement(By.xpath("${DQ}"));`, 'By.xpath(', 'By.xpath(', 'io.appium.java_client.AppiumBy.androidUIAutomator('],
    ['A.java', `import io.appium.java_client.AppiumBy;\ne = driver.findElement(By.xpath("${DQ}"));`, 'By.xpath(', 'By.xpath(', 'AppiumBy.androidUIAutomator('],
    ['A.java', `import io.appium.java_client.MobileBy;\ne = driver.findElement(By.xpath("${DQ}"));`, 'By.xpath(', 'By.xpath(', 'MobileBy.AndroidUIAutomator('],
    ['A.java', `e = driver.findElement(MobileBy.xpath("${DQ}"));`, 'MobileBy.xpath(', 'MobileBy.xpath(', 'MobileBy.AndroidUIAutomator('],
    ['A.java', `@AndroidFindBy(xpath = "${DQ}")\nWebElement e;`, '@AndroidFindBy(xpath =', 'xpath =', 'uiAutomator ='],
    ['A.java', `@AndroidFindBy(priority = 1, xpath = "${DQ}")\nWebElement e;`, '@AndroidFindBy(priority = 1, xpath =', 'xpath =', 'uiAutomator ='],
    ['A.java', `@AndroidFindBys({@AndroidBy(xpath = "${DQ}")})\nWebElement e;`, '@AndroidBy(xpath =', 'xpath =', 'uiAutomator ='],
    ['A.java', `@FindBy(xpath = "${DQ}")\nWebElement e;`, '@FindBy(xpath =', null],
    ['A.java', `@FindBy(how = How.XPATH, using = "${DQ}")\nWebElement e;`, 'How.XPATH, using =', null],
    ['A.java', `e = driver.findElementByXPath("${DQ}");`, 'findElementByXPath(', null],
    ['A.java', `e = driver.findElement(\n    AppiumBy.xpath(\n        "${DQ}"));`, 'AppiumBy.xpath(', 'AppiumBy.xpath(', 'AppiumBy.androidUIAutomator('],
    ['A.java', `@AndroidFindBy(\n    xpath = "${DQ}"\n)\nWebElement e;`, '@AndroidFindBy(xpath =', 'xpath =', 'uiAutomator ='],
    // Kotlin / Groovy
    ['A.kt', `val e = driver.findElement(AppiumBy.xpath("${DQ}"))`, 'AppiumBy.xpath(', 'AppiumBy.xpath(', 'AppiumBy.androidUIAutomator('],
    ['A.kt', `@AndroidFindBy(xpath = "${DQ}")\nlateinit var e: WebElement`, '@AndroidFindBy(xpath =', 'xpath =', 'uiAutomator ='],
    ['A.groovy', `def e = driver.findElement(By.xpath('${SQ}'))`, 'By.xpath(', 'By.xpath(', 'io.appium.java_client.AppiumBy.androidUIAutomator('],
    // Python
    ['a.py', `e = driver.find_element(AppiumBy.XPATH, '${SQ}')`, 'AppiumBy.XPATH', 'AppiumBy.XPATH', 'AppiumBy.ANDROID_UIAUTOMATOR'],
    ['a.py', `B0 = (By.XPATH, "${DQ}")`, 'By.XPATH', 'By.XPATH', "'-android uiautomator'"],
    ['a.py', `from appium.webdriver.common.appiumby import AppiumBy\nB0 = (By.XPATH, "${DQ}")`, 'By.XPATH', 'By.XPATH', 'AppiumBy.ANDROID_UIAUTOMATOR'],
    ['a.py', `e = driver.find_element(MobileBy.XPATH, '${SQ}')`, 'MobileBy.XPATH', 'MobileBy.XPATH', 'MobileBy.ANDROID_UIAUTOMATOR'],
    ['a.py', `e = driver.find_element("xpath", '${SQ}')`, '"xpath"', '"xpath"', '"-android uiautomator"'],
    ['a.py', `e = driver.find_element(by=AppiumBy.XPATH, value='${SQ}')`, 'AppiumBy.XPATH', 'AppiumBy.XPATH', 'AppiumBy.ANDROID_UIAUTOMATOR'],
    ['a.py', `e = driver.find_element(\n    AppiumBy.XPATH,\n    '${SQ}',\n)`, 'AppiumBy.XPATH', 'AppiumBy.XPATH', 'AppiumBy.ANDROID_UIAUTOMATOR'],
    ['a.py', `e = driver.find_element_by_xpath('${SQ}')`, 'find_element_by_xpath(', null],
    // C#
    ['A.cs', `var e = driver.FindElement(MobileBy.XPath("${DQ}"));`, 'MobileBy.XPath(', 'MobileBy.XPath(', 'MobileBy.AndroidUIAutomator('],
    ['A.cs', `var e = driver.FindElement(By.XPath("${DQ}"));`, 'By.XPath(', 'By.XPath(', 'OpenQA.Selenium.Appium.MobileBy.AndroidUIAutomator('],
    ['A.cs', `var e = driver.FindElement("xpath", "${DQ}");`, '"xpath"', '"xpath"', '"-android uiautomator"'],
    ['A.cs', `[FindsByAndroidUIAutomator(XPath = "${DQ}")]\nprivate IWebElement e;`, 'FindsByAndroidUIAutomator(XPath =', 'XPath =', 'AndroidUIAutomator ='],
    ['A.cs', `[FindsBy(How = How.XPath, Using = "${DQ}")]\nprivate IWebElement e;`, 'How.XPath, Using =', null],
    ['A.cs', `var e = driver.FindElementByXPath("${DQ}");`, 'FindElementByXPath(', null],
    // Ruby
    ['a.rb', `e = driver.find_element(:xpath, '${SQ}')`, ':xpath', ':xpath', ':uiautomator'],
    ['a.rb', `e = driver.find_element :xpath => '${SQ}'`, ':xpath', ':xpath', ':uiautomator'],
    ['a.rb', `e = driver.find_element(xpath: '${SQ}')`, 'xpath:', 'xpath:', 'uiautomator:'],
    ['a.rb', `e = xpath('${SQ}')`, 'xpath(', null],
    ['a.rb', `e = xpaths '${SQ}'`, 'xpaths', null],
    // JS / TS
    ['a.js', `I.click({ xpath: '${SQ}' });`, 'xpath:', null],
    ['a.js', `const loc = {\n  xpath:\n    '${SQ}',\n};`, 'xpath:', null],
    ['a.js', 'I.click({ xpath: `//android.widget.Button[@text="${name}"]` });', 'xpath:', null],
    ['a.js', `const e = await driver.findElement('xpath', '${SQ}');`, "'xpath'", "'xpath'", "'-android uiautomator'"],
    ['a.js', `const e = await driver.findElement(By.xpath('${SQ}'));`, 'By.xpath(', null],
    ['a.ts', `const e = await driver.findElements('xpath', '${SQ}');`, "'xpath'", "'xpath'", "'-android uiautomator'"],
    // PHP
    ['a.php', `$e = $driver->findElement(WebDriverBy::xpath('${SQ}'));`, 'WebDriverBy::xpath(', null],
  ];

  for (const [name, source, marker, from, to] of XPATH_STRATEGY_CASES) {
    const { records, after, r } = scan(name, source);
    const plain = text => text.replace(/\($/, '');
    if (to) {
      const i = source.lastIndexOf(from, source.indexOf('//android'));
      const expected = (source.slice(0, i) + to + source.slice(i + from.length))
        .replace(`"${DQ}"`, `"${OUT_DQ}"`).replace(`'${SQ}'`, `'${OUT}'`);
      check(after === expected && records.length === 1 && r.edit.call.from === plain(marker) && r.edit.call.to.endsWith(plain(to)), `strategy rewrite (${name}) ${source}\n     expected: ${expected}`, { after, r });
    } else {
      const want = name === 'a.php' ? ['client-not-supported', 'PHP calls are not rewritten'] : ['call-not-supported', `${marker} has no UiAutomator form`];
      check(after === source && records.length === 1 && r.blocked?.code === want[0] && r.blocked.message === want[1] && r.locator === OUT, `xpath strategy kept (${name}) ${source}`, r);
    }
  }

  // No strategy call: JS/TS strings become WebdriverIO selectors; other
  // languages are reported with the UiSelector and left alone.
  const NO_STRATEGY_CASES = [
    ['a.js', `const a = '${SQ}';`, true],
    ['a.js', `I.click('${SQ}');`, true],
    ['a.js', `const xpath = '${SQ}';`, true], // a variable name is not a strategy
    ['a.ts', `export const s = () => $('${SQ}');`, true],
    ['a.ts', 'export const d = () => $(`//android.widget.Button[@text="${name}"]`);', true],
    ['A.java', `static final String LOC = "${DQ}";`, false],
    ['A.java', `String xpath = "${DQ}";`, false],
    ['A.kt', `const val LOC = "${DQ}"`, false],
    ['a.py', `LOC = '${SQ}'`, false],
    ['a.rb', `LOC = '${SQ}'`, false],
  ];
  for (const [name, source, converts] of NO_STRATEGY_CASES) {
    const { r, after } = scan(name, source);
    check(converts ? after.includes('android=new UiSelector()') && r.edit : after === source && r.blocked?.code === 'no-call', `no xpath strategy (${name}) ${source}`, r);
  }

  // iOS detection runs first: an iOS locator under an XPath strategy is ignored.
  {
    const { r } = scan('A.java', `@iOSXCUITFindBy(xpath = "//XCUIElementTypeButton[@name='OK']")\nWebElement e;`);
    check(r.status === 'ignored' && r.reason.code === 'other-platform', 'xpath strategy ios', r);
  }

  // Only the call the string is passed to counts: an XPath call that closed
  // earlier on the same line does not affect the next string.
  {
    const { r } = scan('A.java', `driver.findElement(By.xpath("//a")); String loc = "${DQ}";`);
    check(r.blocked?.code === 'no-call', 'xpath strategy closed call', r);
  }
}

// =====================================================================
// SCANNER: runtime values — placeholders and concatenation, with the real
// converter and --loose. [file, source, expected file after | null (untouched), close]; a close one stays without --loose
// =====================================================================
console.log('— SCANNER: runtime values —');
{
  const U = 'new UiSelector()';
  const real = { convert: undefined, loose: true };
  const RUNTIME_CASES = [
    ['a.ts', 'const d = (name) => $(`//*[@text="${name}"]`);', `const d = (name) => $(\`android=${U}.text("\${name}")\`);`, true],
    ['a.ts', 'const d = (name) => $(`//*[contains(@text,"${name}")]`);', `const d = (name) => $(\`android=${U}.textMatches("(?s).*\\\\Q\${name}\\\\E.*")\`);`, true],
    ['A.java', 'e = driver.findElement(AppiumBy.xpath(String.format("//*[@text=\'%s\']", name)));',
      `e = driver.findElement(AppiumBy.androidUIAutomator(String.format("${U}.text(\\"%s\\")", name)));`, true],
    ['A.java', 'e = driver.findElement(AppiumBy.xpath("//*[@text=\'" + name + "\']"));',
      `e = driver.findElement(AppiumBy.androidUIAutomator("${U}.text(\\"" + name + "\\")"));`, true],
    ['A.java', 'e = driver.findElement(AppiumBy.xpath("//*[@resource-id=\'" + pkg + ":id/" + ids.get(0) + "\']"));',
      `e = driver.findElement(AppiumBy.androidUIAutomator("${U}.resourceId(\\"" + pkg + ":id/" + ids.get(0) + "\\")"));`, true],
    // runtime values in a later piece keep their own names
    ['A.kt', 'val e = driver.findElement(AppiumBy.xpath("//*[@resource-id=\'" + rid + "\'][@content-desc=\'$a\'][@text=\'$b\']"))',
      `val e = driver.findElement(AppiumBy.androidUIAutomator("${U}.resourceId(\\"" + rid + "\\").description(\\"$a\\").text(\\"$b\\")"))`, true],
    // a private-use character written in a later piece is text, not a runtime value
    ['A.java', 'e = driver.findElement(AppiumBy.xpath("//*[@text=\'" + x + "\'][@content-desc=\'\\uF8FF\']"));',
      `e = driver.findElement(AppiumBy.androidUIAutomator("${U}.text(\\"" + x + "\\").description(\\"\\uF8FF\\")"));`, true],
    ['A.kt', 'val e = driver.findElement(AppiumBy.xpath("//*[@text=\'$name\']"))', `val e = driver.findElement(AppiumBy.androidUIAutomator("${U}.text(\\"$name\\")"))`, true],
    ['a.py', 'e = driver.find_element(AppiumBy.XPATH, f\'//*[@text="{name}"]\')', `e = driver.find_element(AppiumBy.ANDROID_UIAUTOMATOR, f'${U}.text("{name}")')`, true],
    ['a.py', 'e = driver.find_element(AppiumBy.XPATH, \'//*[@text="{}"]\'.format(name))', `e = driver.find_element(AppiumBy.ANDROID_UIAUTOMATOR, '${U}.text("{}")'.format(name))`, true],
    ['A.cs', 'var e = driver.FindElement(MobileBy.XPath($"//*[@text=\'{name}\']"));', `var e = driver.FindElement(MobileBy.AndroidUIAutomator($"${U}.text(\\"{name}\\")"));`, true],
    ['a.rb', 'e = driver.find_element(:xpath, "//*[@text=\'#{name}\']")', `e = driver.find_element(:uiautomator, "${U}.text(\\"#{name}\\")")`, true],
    // a runtime class name goes into className()
    ['A.java', 'e = driver.findElement(AppiumBy.xpath("//" + cls + "[@text=\'OK\']"));',
      `e = driver.findElement(AppiumBy.androidUIAutomator("${U}.className(\\"" + cls + "\\").text(\\"OK\\")"));`, true],
    ['a.py', 'e = driver.find_element(AppiumBy.XPATH, f\'//{cls}[@text="OK"]\')', `e = driver.find_element(AppiumBy.ANDROID_UIAUTOMATOR, f'${U}.className("{cls}").text("OK")')`, true],
    // a runtime index goes into index()
    ['A.kt', 'val e = driver.findElement(AppiumBy.xpath("//android.widget.ImageView[@index=\'$i\']"))',
      `val e = driver.findElement(AppiumBy.androidUIAutomator("${U}.className(\\"android.widget.ImageView\\").index($i)"))`, true],
    // a runtime position: the host expression minus one, where the string syntax evaluates it
    ['a.ts', 'const e = $(`(//*[@text="OK"])[${i}]`);', `const e = $(\`android=${U}.text("OK").instance(\${i - 1})\`);`, true],
    ['a.ts', 'const e = $(`(//*[@text="OK"])[${this.index + 1}]`);', `const e = $(\`android=${U}.text("OK").instance(\${this.index})\`);`, true],
    ['a.ts', 'const e = $(`(//*[@text="OK"])[${a ? 1 : 2}]`);', `const e = $(\`android=${U}.text("OK").instance(\${(a ? 1 : 2) - 1})\`);`, true],
    ['a.py', 'e = driver.find_element(AppiumBy.XPATH, f\'(//*[@text="OK"])[{i}]\')', `e = driver.find_element(AppiumBy.ANDROID_UIAUTOMATOR, f'${U}.text("OK").instance({i - 1})')`, true],
    ['A.cs', 'var e = driver.FindElement(MobileBy.XPath($"(//*[@text=\'OK\'])[{i}]"));', `var e = driver.FindElement(MobileBy.AndroidUIAutomator($"${U}.text(\\"OK\\").instance({i - 1})"));`, true],
    ['A.kt', 'val e = driver.findElement(AppiumBy.xpath("(//*[@text=\'OK\'])[$i]"))', `val e = driver.findElement(AppiumBy.androidUIAutomator("${U}.text(\\"OK\\").instance(\${i - 1})"))`, true],
    ['a.rb', 'e = driver.find_element(:xpath, "(//*[@text=\'OK\'])[#{i}]")', `e = driver.find_element(:uiautomator, "${U}.text(\\"OK\\").instance(#{i - 1})")`, true],
    // ... and skipped where it cannot: %d, format {}, concatenation
    ['A.java', 'e = driver.findElement(AppiumBy.xpath(String.format("(//*[@text=\'OK\'])[%d]", i)));', null],
    ['a.py', 'e = driver.find_element(AppiumBy.XPATH, \'(//*[@text="OK"])[{}]\'.format(i))', null],
    ['A.java', 'e = driver.findElement(AppiumBy.xpath("(//android.widget.Button)[" + i + "]"));', null],
    // a value outside every literal: the string alone is not the locator
    ['A.java', 'e = driver.findElement(AppiumBy.xpath(BASE + "//*[@text=\'OK\']"));', null],
    ['A.java', 'e = driver.findElement(AppiumBy.xpath("//*[@text=\'OK\']" + suffix));', null],
    // a backslash in the source literal is written back escaped
    ['A.java', 'e = driver.findElement(AppiumBy.xpath("//*[@text=\'C:\\\\Temp\']"));', `e = driver.findElement(AppiumBy.androidUIAutomator("${U}.textMatches(\\"C:\\\\x5cTemp\\")"));`, false],
  ];
  for (const [name, source, want, warn] of RUNTIME_CASES) {
    const { after, records, r } = scan(name, source, real);
    const good = want === null ? after === source && records.length === 1 && !r.edit
      : after === want && r.status === (warn ? 'close' : 'exact') && (scan(name, source, { convert: undefined }).after === source) === Boolean(warn);
    if (good) ok();
    else fail(`runtime (${name}) ${source}\n     expected: ${want === null ? 'untouched' : want}${warn ? ' (close)' : ''}\n     got:      ${after}  records=${JSON.stringify(records)}`);
  }
}

// =====================================================================
// SCANNER: the string is not the whole locator — with the real converter. The files are written and read back.
// [file, source, expected]: a string is the file after --write --loose; a list is the outcome of each record, 'edit' or a
// code, and the file stays as it was when nothing in it is 'edit'.
// =====================================================================
console.log('— SCANNER: a part of the locator —');
{
  const A = `//*[@text='a']`, B = `//*[@text='b']`;
  const S = `new UiSelector().text("a")`, SQ = S.replace(/"/g, '\\"');
  const PART = 'call-not-supported', JOINED = 'unreadable-string', ORDER = 'string-not-writable', NAME = 'no-call';
  // The files of a folder after `--write`, and the outcome of each record
  const writeAll = (files, loose = true) => {
    const root = makeTempRoot('uisel-part-');
    try {
      for (const [name, text] of Object.entries(files)) writeFileSync(join(root, name), text);
      const report = scanPath(root, { write: true, loose });
      return {
        problems: checkReport(report),
        after: Object.fromEntries(Object.keys(files).map(name => [name, readFileSync(join(root, name), 'utf8')])),
        outcomes: report.records.map(r => (r.edit ? 'edit' : r.blocked?.code ?? r.reason.code)),
      };
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  };
  const find = 'd.find_element(AppiumBy.XPATH, ';
  const PARTS = [
    // the string is the first part of the argument
    ['a.py', `${find}"${A}" if new else "${B}")`, [PART, NAME]],
    ['a.py', `${find}\n    "${A}"\n    if new\n    else other)`, [PART]],
    ['a.py', `${find}"${A}" or other)`, [PART]],
    ['a.py', `${find}"//*[@text='%s']" % a if new else other)`, [PART]],
    ['a.rb', `d.find_element(:xpath, "${A}" || other)`, [PART]],
    ['A.cs', `d.FindElement(MobileBy.XPath("${A}" ?? other));`, [PART]],
    ['a.ts', `d.findElement('xpath', "${A}" || other);`, [PART]],
    ['A.java', `d.findElement(AppiumBy.xpath("${A}".concat("/b")));`, [PART]],
    // ... or is joined with more text after a format call
    ['A.java', `d.findElement(AppiumBy.xpath(String.format("//*[@text='%s']", a) + "/android.widget.TextView"));`, [JOINED]],
    ['A.cs', `d.FindElement(MobileBy.XPath(string.Format("//*[@text='{0}']", a) + tail));`, [JOINED]],
    ['a.py', `${find}"//*[@text='%s']" % a + "/android.widget.TextView")`, [JOINED]],
    ['a.py', `${find}"//*[@text='{}']".format(f(a, ")")) + tail)`, [JOINED]],
    ['a.py', `${find}"${A}"\n    "/android.widget.TextView")`, [JOINED]],
    ['a.py', `#\n# Licence\n${find}"${A}" if new else "${B}")`, [PART, NAME]], // a comment that ends at offset 1
    // the whole argument
    ['a.py', `${find}"//*[@text='%s']" % name)`, `d.find_element(AppiumBy.ANDROID_UIAUTOMATOR, "${SQ.replace('"a', '"%s')}" % name)`],
    ['a.py', `${find}"//*[@text='%s']" % (f(name, "x"),))`, ['edit']],
    ['a.py', `${find}"//*[@text='%s']" % "OK")`, ['edit']],
    ['a.py', `${find}"//*[@text='{}']".format(name))`, ['edit']],
    ['a.py', `${find}"${A}")  # or "x"\n`, ['edit']],
    ['a.py', `${find}"${A}",  # the a\n)`, ['edit']],
    ['a.py', `LOC = AppiumBy.XPATH, "${A}"\nif x:\n    pass\n`, ['edit']],
    ['a.py', `by, value = AppiumBy.XPATH, "${A}"\nd.find_element(by, value)\n`, ['edit']],
    ['a.py', `d.find_element(\n    by=AppiumBy.XPATH,\n    value="${A}"\n    "/android.widget.TextView")`, [JOINED]],
    ['a.py', `d.find_element(\n    by=AppiumBy.XPATH,\n    value="${A}"\n    if new\n    else other)`, [PART]],
    ['a.py', `L["save-btn"] = AppiumBy.XPATH, "${A}"\nx = 1\n`, ['edit']],
    ['a.py', `by = AppiumBy.XPATH, "${A}"\nd.find_element(*by)\n`, ['edit']],
    ['a.py', `def save(self): return AppiumBy.XPATH, "${A}"\n\ndef b(self): pass\n`, ['edit']],
    ['a.py', `L["a"] = AppiumBy.XPATH, "${A}"\nx = 1\n`, ['edit']],
    ['a.rb', `LOC = { xpath: "${A}".freeze }`, ['edit']],
    ['a.rb', `LOC = [:xpath, "${A}".strip.freeze]`, ['edit']],
    ['a.py', `d.find_element(\n    by=AppiumBy.XPATH,\n    value="${A}" if new else other)`, [PART]],
    ['a.rb', `d.find_element(:xpath, "//*[@text='%s']" % name)`, ['edit']],
    ['a.rb', `find_element :xpath, '//*[@text="a"]' if visible\n`, `find_element :uiautomator, '${S}' if visible\n`],
    ['a.rb', `find_element :xpath, '//*[@text="a"]' rescue nil\n`, `find_element :uiautomator, '${S}' rescue nil\n`],
    ['a.rb', `find_element :xpath, '//*[@text="a"]'\nif visible\nend\n`, ['edit']],
    ['A.java', `d.findElement(AppiumBy.xpath(String.format("//*[@text='%s']", a)));`, `d.findElement(AppiumBy.androidUIAutomator(String.format("${SQ.replace('"a', '"%s')}", a)));`],
    ['A.kt', `d.findElement(AppiumBy.xpath("//*[@text='%s']".format(a)))`, ['edit']],

    // a JS/TS string deeper inside an XPath call
    ['a.ts', `By.xpath(a ? "${A}" : "${B}")`, [PART, PART]],
    ['a.ts', `By.xpath(custom || "${A}")`, [PART]],
    ['a.ts', `By.xpath(custom ?? "${A}")`, [PART]],
    ['a.ts', `By.xpath(/* the 'a' */ custom ?? // or\n "${A}")`, [PART]],
    ['a.ts', `const l = { xpath: a ? "${A}" : "${B}" };`, [PART, PART]],
    ['a.ts', `d.findElement('xpath', custom || "${A}")`, [PART]],
    ['a.ts', `By.xpath(pick(a, "${A}"))`, [PART]],
    ['a.ts', `const l = { using: 'xpath', value: "${A}" };`, [PART]],
    // not inside one
    ['a.ts', `$(a ? "${A}" : "${B}")`, `$(a ? "android=${SQ}" : "android=${SQ.replace('\\"a', '\\"b')}")`],
    ['a.ts', `$(custom || "${A}")`, ['edit']],
    ['a.ts', `it('xpath', async () => { await $("${A}").click(); });`, ['edit']],
    ['a.ts', `it('xpath', () => $("${A}"));`, ['edit']],
    ['a.ts', `d.findElement('xpath', x); $("${A}");`, ['edit']],
    ['a.ts', `f({ xpath: x, css: y }, "${A}");`, ['edit']],

    // a JS/TS constant that is used as an XPath
    ['a.ts', `const X = "${A}";\nd.findElement(By.xpath(X));`, [NAME]],
    ['a.ts', `const X: string = "${A}";\nconst l = { xpath: X };`, [NAME]],
    ['a.ts', `const L = { save: "${A}", 'x': 1 };\nd.findElement('xpath', L.save);`, [NAME]],
    ['a.ts', `const L = { 'save': "${A}" };\nd.findElement('xpath', a ? b : L.save);`, [NAME]],
    ['a.ts', `const X = a ? "${A}" : "${B}";\nBy.xpath(X);`, [NAME, NAME]],
    ['a.ts', `const X = (n: number): string => "${A}";\nBy.xpath(X(1));`, [NAME]],
    ['a.ts', `const X = ["${A}", "${B}"];\nBy.xpath(X[0]);`, [NAME, NAME]],
    ['a.ts', `class P {\n  get save() {\n    log();\n    return "${A}";\n  }\n  tap() { return By.xpath(this.save); }\n}`, [NAME]],
    ['a.ts', `enum L { SAVE = "${A}" }\nconst l = { using: 'xpath', value: L.SAVE };`, [NAME]],
    ['a.ts', `const xpath = "${A}";\nI.click({ xpath });`, [NAME]],
    ['a.ts', `const X = "${A}";\nBy.xpath(\`(\${X})[2]\`);`, [NAME]],
    ['a.ts', `const L = { 'save-btn': "${A}" };\nBy.xpath(L['save-btn']);`, [NAME]],
    ['a.ts', `const L = { 'save-btn': "${A}" };\n$(L['save-btn'] + '/a');`, [NAME]],
    ['a.ts', `const L = { 'the button': "${A}" };\n$(\`\${L['the button']}/a\`);`, [NAME]],
    ['a.ts', `const L = ["${A}"];\n$(L[0] + '/a');`, [NAME]],
    ['a.ts', `const u = s.replace(/^https?:\\/\\//, ''); const X = "${A}";\nBy.xpath(X);`, [NAME]],
    ['a.ts', `const u = s.split(/[/*]/);\nconst X = "${A}";\nBy.xpath(X);`, [NAME]],
    ['a.ts', `const f = n => {\n${`  if (n) return "${A}";\n`.repeat(100)}};\nBy.xpath(f(1));`, Array(100).fill(NAME)],
    ['a.ts', `const X = [\n${`  "${A}",\n`.repeat(1100)}];`, [...Array(1000).fill('edit'), ...Array(100).fill(NAME)]], // too far to tell
    // a constant used whole, and names that only look alike
    ['a.ts', `const X = "${A}";\nawait $(X).click();`, `const X = "android=${SQ}";\nawait $(X).click();`],
    ['a.ts', `const X = "${A}";\nconsole.log('rows: ' + $$(X).length);`, ['edit']],
    ['a.ts', `const X = "${A}";\nconst XY = 1;\nBy.xpath(XY);`, ['edit']],
    ['a.ts', `const X = "${A}";\nit('xpath', async () => { await $(X); });`, ['edit']],

    // %s and {} take the next argument, so they cannot change places
    ['a.py', `${find}"//*[@text='{}' and @class='{}']".format(a, b))`, [ORDER]],
    ['a.py', `${find}"//*[@text='%s' and @class='%s']" % (a, b))`, [ORDER]],
    ['A.java', `d.findElement(AppiumBy.xpath(String.format("//*[@text='%s' and @class='%s']", a, b)));`, [ORDER]],
    ['A.java', `d.findElement(AppiumBy.xpath(String.format("//*[@class='%s' and @text='%s']", a, b)));`, ['edit']],
    ['A.java', `d.findElement(AppiumBy.xpath(String.format("//*[@text='%1$s' and @class='%2$s']", a, b)));`,
      `d.findElement(AppiumBy.androidUIAutomator(String.format("new UiSelector().className(\\"%2$s\\").text(\\"%1$s\\")", a, b)));`],
    ['a.py', `${find}"//*[@text='{0}' and @class='{1}']".format(a, b))`, ['edit']],
    ['a.py', `${find}f"//*[@text='{a}' and @class='{b}']")`, ['edit']],
  ];
  for (const [name, source, want] of PARTS) {
    const { after, outcomes, problems } = writeAll({ [name]: source });
    const text = after[name];
    const good = typeof want === 'string' ? text === want
      : outcomes.join() === want.join() && (text !== source) === want.includes('edit');
    check(good && !problems.length, `part (${name}) ${source}`, { want, outcomes, text, problems });
  }

  // The use is in another file of the folder. [the file with the constant, the file that uses it, is the constant changed]
  const DECLARED = `export const LIST = "${A}";\nexport const L = { save: "${B}" };\n`;
  for (const [use, list, save] of [
    ['d.findElement(By.xpath(LIST));', false, true],
    ['const l = { xpath: LIST };', false, true],
    [`d.findElement('xpath', L.save);`, true, false],
    [`$(LIST + '//android.widget.TextView');`, false, true],
    ['$(`${LIST}/android.widget.TextView`);', false, true],
    ['$(`(${L.save})[2]`);', true, false],
    ['$(LIST + row(1));', false, true],
    [`$(L['save'] + '/android.widget.TextView');`, true, false],
    [`By.xpath(L['save']);`, true, false],
    ['const y = top + LIST.height;', true, true],
    ['$(LIST); $(L.save); console.log("tap " + LIST);', true, true],
  ]) {
    for (const [a, b] of [['a.ts', 'b.js'], ['b.ts', 'a.js']]) { // read before and after
      const { after } = writeAll({ [a]: DECLARED, [b]: use }, false);
      const [first, second] = after[a].split('\n').map(line => line.includes('android='));
      check(first === list && second === save, `constant used in another file: ${use}`, after);
    }
  }
}

// =====================================================================
// SCANNER: refusals — inputs the scanner must decline to touch.
// =====================================================================
console.log('— SCANNER: refusals —');
{
  // A file that is not valid UTF-8 is left byte-for-byte alone: decoding
  // latin-1 as utf8 would replace every undecodable byte in the whole file.
  const root = makeTempRoot('uisel-latin1-');
  try {
    const file = join(root, 'legacy.properties');
    const before = Buffer.concat([
      Buffer.from('x=//android.widget.Button[@text="caf'),
      Buffer.from([0xe9]),
      Buffer.from('"]\n'),
    ]);
    writeFileSync(file, before);
    const report = scanPath(root, { write: true, convert: FAKE });
    check(readFileSync(file).equals(before) && report.files === 0 && !report.records.length
      && report.errors[0]?.file === 'legacy.properties' && report.errors[0].error === 'not valid UTF-8' && !checkReport(report).length, 'non-UTF-8', report);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

{
  // A UTF-8 file with a BOM is valid and still processed.
  const { edits } = scan('a.js', '\uFEFF' + `const l = '//android.widget.Button[@text="OK"]';`);
  check(edits === 1, 'BOM', edits);
}

{
  // walkDir never follows a symlink out of the target tree.
  const root = makeTempRoot('uisel-symlink-');
  try {
    const target = join(root, 'target');
    const outside = join(root, 'outside');
    mkdirSync(target);
    mkdirSync(outside);
    writeFileSync(join(target, 'a.js'), '// in tree');
    writeFileSync(join(outside, 'secret.js'), '// out of tree');
    let linked = true;
    try {
      symlinkSync(outside, join(target, 'escape'), 'junction');
    } catch {
      linked = false;
    }
    const visited = [];
    if (linked) walkDir(target, p => visited.push(p));
    if (!visited.some(p => p.includes('secret'))) ok();
    else fail(`walkDir: followed a symlink out of the tree, visited ${JSON.stringify(visited)}`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

{
  // An unreadable/missing directory is reported and stepped over.
  let threw = false;
  try {
    walkDir(join(tmpdir(), 'uisel-does-not-exist-' + Date.now()), () => {});
  } catch {
    threw = true;
  }
  if (!threw) ok();
  else fail('walkDir: an unreadable directory aborted the scan');
}

{
  // scanPath: files by their path in the scan root, other extensions left out; write goes through a temporary file, so the
  // mode is kept and nothing is left behind; preview writes nothing.
  const root = makeTempRoot('uisel-scan-');
  try {
    const SOURCE = `const l = '//android.widget.Button[@text="OK"]';`;
    mkdirSync(join(root, 'pages'));
    const file = join(root, 'pages', 'index.ts');
    writeFileSync(file, SOURCE);
    writeFileSync(join(root, 'a.unknown'), SOURCE);
    chmodSync(file, 0o640);
    const mode = statSync(file).mode;
    const preview = scanPath(root, { convert: FAKE });
    check(readFileSync(file, 'utf8') === SOURCE && preview.mode === 'preview' && preview.files === 1 && preview.summary.edits === 1
      && preview.records[0].file === 'pages/index.ts' && !checkReport(preview).length, 'scanPath preview', preview);
    check(scanPath(file, { convert: FAKE }).records[0].file === 'index.ts', 'scanPath on one file', null);
    const written = scanPath(root, { convert: FAKE, write: true, appium3: true });
    check(readFileSync(file, 'utf8').includes(OUT) && statSync(file).mode === mode && readdirSync(join(root, 'pages')).length === 1
      && written.mode === 'write' && written.options.appium3 === true && !checkReport(written).length, 'scanPath write', written);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

// =====================================================================
// CLI — runs the real binary: the guards live in the `require.main` block.
// =====================================================================
console.log('— CLI —');
{
  const EXACT = 'const a = "//android.widget.Button[@text=\'Go\']";\n';
  const CLOSE = 'const b = "//*[@resource-id=\'com.app:id/list\']//android.widget.CheckBox";\n';
  const run = (args, prepare = () => true) => {
    const root = makeTempRoot('uisel-cli-');
    const file = join(root, 'tests', 'spec.js');
    try {
      mkdirSync(join(root, 'tests'));
      writeFileSync(file, EXACT + CLOSE);
      if (!prepare(root)) return null;
      const { status, stdout, stderr } = spawnSync(process.execPath, [CLI, ...args], { cwd: root, encoding: 'utf8', timeout: 20000 });
      let report = null;
      if (args.includes('--json')) try { report = JSON.parse(stdout); } catch {}
      const [a, b] = readFileSync(file, 'utf8').split('\n');
      return { status, stdout, stderr, report, exact: `${a}\n` !== EXACT, close: `${b}\n` !== CLOSE, left: readdirSync(root).length };
    } finally {
      try { chmodSync(join(root, 'tests', 'b.js'), 0o644); } catch {}
      rmSync(root, { recursive: true, force: true });
    }
  };
  const cli = (label, args, good) => { const got = run(args); check(good(got), `CLI ${label}`, got); };

  cli('preview', ['./tests'], r => r.status === 0 && !r.exact && !r.close && /would change: 1\n/.test(r.stdout) && /needs-loose/.test(r.stdout));
  cli('--write', ['./tests', '--write'], r => r.status === 0 && r.exact && !r.close);
  cli('--write --loose', ['./tests', '--write', '--loose'], r => r.status === 0 && r.exact && r.close);
  // --json: the report on stdout, no file next to it
  cli('--json', ['./tests/spec.js', '--json', '--appium3'], r => r.status === 0 && r.left === 1 && r.report && !checkReport(r.report).length
    && r.report.options.appium3 && r.report.records[0].file === 'spec.js' && r.report.records[1].blocked.code === 'needs-loose'
    && r.report.records[0].edit.string === '"android=new UiSelector().className(\\"android.widget.Button\\").text(\\"Go\\")"');
  // wrong arguments: exit 1, nothing written. The flags removed in 3.0 are among them.
  for (const args of [[], ['--write'], ['./tests', './tests', '--write'], ['./missing', '--write'], ['./tests', '--wirte'],
    ['./tests', '--write', '--exact'], ['./tests', '--write', '--dry-run'], ['./tests', '--write', '--quiet']]) {
    cli(args.join(' ') || 'with no arguments', args, r => r.status === 1 && !r.exact && !r.close && r.stderr);
  }
  cli('--version', ['--version'], r => r.status === 0 && r.stdout.trim() === require('./package.json').version);
  cli('--help', ['--help'], r => r.status === 0 && ['--write', '--loose', '--appium3', '--json'].every(f => r.stdout.includes(f)));
  // An unreadable file: the rest is still scanned, the report lists it, exit 2.
  {
    const r = run(['./tests', '--json'], root => {
      const locked = join(root, 'tests', 'b.js');
      writeFileSync(locked, EXACT);
      chmodSync(locked, 0o000);
      try { readFileSync(locked); return false; } catch { return true; }
    });
    if (r) check(r.status === 2 && r.report.files === 1 && r.report.errors[0].file === 'b.js' && r.report.errors[0].error.startsWith('cannot read') && !checkReport(r.report).length, 'CLI unreadable file', r);
  }
}

// =====================================================================
// CONTRACT — contract/README.md: the schema accepts the right examples and rejects the wrong ones; the scanner gives
// the status and code of every case, in a report the schema accepts.
// =====================================================================
console.log('— CONTRACT —');
{
  const { valid, invalid } = require('./contract/examples.json');
  const { cases } = require('./contract/cases.json');
  const problems = e => (e.report ? checkReport(e.report) : checkResult(e.result));
  for (const e of valid) check(!problems(e).length, `accepts: ${e.name}`, problems(e));
  for (const e of invalid) check(problems(e).length, `rejects: ${e.name}`, []);

  // {own}: an Android class; {other}: an iOS one; {attr}: an attribute that converts exactly
  const fill = text => text.replaceAll('{own}', 'android.widget.Button').replaceAll('{other}', 'XCUIElementTypeButton').replaceAll('{attr}', 'text');
  const root = makeTempRoot('uisel-contract-');
  try {
    for (const c of cases) for (const loose of [false, true]) {
      const file = join(root, `case${c.ext}`);
      writeFileSync(file, fill(c.source));
      const report = scanPath(file, { loose });
      const [r] = report.records;
      check(!checkReport(report).length && report.records.length === (c.records ?? 1) && (!r || (r.status === c.status
        && r.reason?.code === c.reason && r.blocked?.code === c.blocked && Boolean(r.edit) === Boolean(c.edit))), `case: ${c.name}, loose ${loose}`, report);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

// =====================================================================
// REGEX SAFETY — a run of backslashes in an unterminated string once made
// the scanning regex backtrack exponentially. Run in a child process with a
// hard timeout so a hang fails the suite instead of stalling it.
// =====================================================================
console.log('— REGEX SAFETY —');
{
  const budgetMs = 5000;
  const script = `
    const { scanText } = require(${JSON.stringify(join(__dirname, 'lib', 'scanner'))});
    scanText('const l = "//android.widget.Button' + '\\\\'.repeat(200), '.js');
    // names in use: brackets and templates that never close
    for (const s of ['\${x ', 'x(', 'By.xpath(', 'x + ', 'x.', '} ', ', ']) scanText('const x = "//*[@text=1]";' + s.repeat(10000), '.js');
  `;
  try {
    execFileSync(process.execPath, ['-e', script], { timeout: budgetMs, stdio: 'pipe' });
    ok();
  } catch (e) {
    fail(`REGEX SAFETY scanner: ${e.killed || e.signal ? `did not finish within ${budgetMs}ms` : e.message}`);
  }
}

// =====================================================================
// CORPUS — the R corpus is well-formed and the context files scan as
// audit/corpus/contexts/expected.json says (stage 2).
// =====================================================================
console.log('— CORPUS —');
{
  const corpus = require('./audit/corpus/android-locators.json');
  const KINDS = new Set(['xpath', 'xpath-dynamic', 'xpath-ios', 'xpath-web']);
  const FIELDS = ['id', 'kind', 'quote', 'source', 'count', 'project', 'lang', 'strategy'];
  const bad = corpus.filter((e, i) => e.id !== `A${String(i + 1).padStart(4, '0')}`
    || JSON.stringify(Object.keys(e)) !== JSON.stringify(FIELDS)
    || !KINDS.has(e.kind) || !["'", '"', '`'].includes(e.quote)
    || !(e.count >= 1) || !isLikelyXpathLocator(e.source));
  if (corpus.length > 1000 && bad.length === 0) ok();
  else fail(`corpus: ${corpus.length} entries, malformed: ${JSON.stringify(bad.slice(0, 3))}`);

  // The converter never throws on a real literal: every one converts or skips
  // with a reason (audit/corpus/convert.js reads them as the scanner does).
  {
    const { convertEntry } = require('./audit/corpus/convert');
    const crashed = [];
    for (const e of corpus) {
      try {
        const r = convertEntry(e);
        if (r.outcome === 'skip' && !r.reason) crashed.push(`${e.id}: skip without a reason`);
      } catch (err) {
        crashed.push(`${e.id}: ${err.message}`);
      }
    }
    if (crashed.length === 0) ok();
    else fail(`corpus through the converter: ${crashed.slice(0, 5).join('; ')}`);
  }

  const sources = readFileSync(join(__dirname, 'audit/corpus/sources.md'), 'utf8');
  const missing = [...new Set(corpus.map((e) => e.project))].filter((p) => !sources.includes(`[${p}](`));
  if (missing.length === 0) ok();
  else fail(`corpus: projects not in sources.md: ${missing.join(', ')}`);

  const dir = join(__dirname, 'audit/corpus/contexts');
  const expected = require('./audit/corpus/contexts/expected.json');
  for (const [file, want] of Object.entries(expected)) {
    // the strategy calls the scanner sees, from what it passes to the converter
    const strategies = {};
    const seen = (x, o) => { if (o.marker) strategies[o.marker] = (strategies[o.marker] || 0) + 1; return FAKE(x); };
    const { records } = scan(file, readFileSync(join(dir, file), 'utf8'), { convert: seen });
    if (records.length === want.found && JSON.stringify(strategies) === JSON.stringify(want.strategies)) ok();
    else fail(`context ${file}: found ${records.length}, strategies ${JSON.stringify(strategies)}; want ${want.found}, ${JSON.stringify(want.strategies)}`);
  }
}

// =====================================================================
// CAPABILITIES — a skip probe that agrees with the XPath is a "New capability" until decided; the deferred list
// is read from docs/known-issues.md.
// =====================================================================
console.log('— CAPABILITIES —');
{
  const { possibleConversions, newCapabilities } = require('./audit/capabilities');
  const cases = [{ id: 'A01', expect: 'unsupported', xpath: '//a', reason: 'r' }, { id: 'A02', expect: 'exact', xpath: '//b' }];
  const pair = (outcome, n) => ({ xpath: { n }, probe: { uiselector: 'u', outcome } });
  const found = (runs, decided = {}) => newCapabilities(runs, cases, ['s1', 's2'], decided).map(f => f.id).join();
  const equal = { 'A01|s1': pair('EQUAL', 0), 'A01|s2': pair('EQUAL', 2), 'A02|s1': pair('EQUAL', 1), 'A02|s2': pair('EQUAL', 1) };
  const got = [
    found(equal),
    found(equal, { A01: 'why' }),
    found({ ...equal, 'A01|s2': pair('SET_DIFFERS', 2) }),
    found({ ...equal, 'A01|s2': pair('EQUAL', 0) }), // nothing found anywhere
    found({ 'A01|s1': pair('EQUAL', 1) }), // a partial run
  ];
  if (JSON.stringify(got) === JSON.stringify(['A01', '', '', '', ''])) ok();
  else fail(`newCapabilities: ${JSON.stringify(got)}`);
  const rows = possibleConversions('x\n## Possible new conversions\n\ntext\n\n| C | Why | Since |\n| --- | --- | --- |\n| `a \\| b` | no use | d |\n\n## Next\n| no |\n');
  if (JSON.stringify(rows) === JSON.stringify([['`a | b`', 'no use', 'd']])) ok();
  else fail(`possibleConversions: ${JSON.stringify(rows)}`);
  if (possibleConversions().every(r => r.length === 3)) ok();
  else fail('possibleConversions: a row of docs/known-issues.md does not have 3 cells');
}

// =====================================================================
// SKILL — the Claude Code skill's read-only entry point finds this checkout.
// =====================================================================
console.log('— SKILL —');
{
  const SKILL = join(__dirname, '.claude/skills/xpath-to-uiselector/scripts/convert.js');
  const run = (...args) => JSON.parse(execFileSync(process.execPath, [SKILL, ...args], { stdio: 'pipe', timeout: 20000 }).toString());
  const r = run('//*[@text="OK"]', '//a/b', '"new UiSelector().text(\\"x\\")"', 'android=new UiSelector().text("x")', '//XCUIElementTypeButton', 'id=login');
  const got = r.results.map(x => x.status).join(',');
  if (got === 'exact,close,unsupported,ignored,ignored,ignored') ok();
  else fail(`skill: statuses ${got}`);
  if (r.engine.source === 'repository' && r.results[0].locator === 'new UiSelector().text("OK")') ok();
  else fail(`skill: engine ${r.engine.source}, locator ${r.results[0].locator}`);
  if (JSON.stringify(r.summary) === '{"exact":1,"close":1,"unsupported":1,"ignored":3,"edits":0,"blocked":0}') ok();
  else fail(`skill: summary ${JSON.stringify(r.summary)}`);
}

console.log(`\n${failed === 0 ? '✅' : '⚠️'} ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
