# Known issues and ideas

Problems that were found and deliberately not fixed, sorted by priority. A finding is fixed at once only when it gives
a silently wrong result (a broken or changed locator reported as success, a file written wrongly) or a crash on input
a real user could have. Everything else lands here and is fixed together with a change that already edits that code.
A row leaves this file when it is fixed or when it turns out to matter (a user report, a corpus hit).

- **P1**: silently wrong result on realistic input. Never stays here: fix it.
- **P2**: wrong or confusing but visible to the user (a compile error, a runtime exception, a missing warning), or
  a silent case that needs more than one file to see.
- **P3**: needs input that real code does not contain, or is cosmetic.

"Corpus" is the 1884 real-world literals in [audit/corpus/](../audit/corpus/). It holds string literals, not whole
files, so it cannot show how a string is joined or imported.

Last reviewed: 2026-12-17 (Appium 4 re-check). Before that: 2026-10-26 (code review of `lib/`; findings 1–3 fixed in PRs #35 and #36).

| Priority | Title | Item | Seen in the corpus | Fix when |
|---|---|---|---|---|
| P1 | The string is only the first part of the argument | Python `find_element(AppiumBy.XPATH, "//…" if a else "//…")`, `"//…" or other`, Ruby `"//…" \|\| other`, C# `"//…" ?? other`: the call and the first string are rewritten as `exact`, the other value stays an XPath in a UiAutomator call. With `--loose` also `String.format("//…[@text='%s']", a) + "/…"`: an XPath tail after a UiSelector. 2.0.0 does the same. | not measured (the corpus has literals only) | Waits for the maintainer's yes; xpath-to-class-chain has the check (`restOfArgument` in `lib/scantext.js`) |
| P1 | A JS/TS string deeper inside an XPath call | `By.xpath(a ? '//…' : '//…')`, `By.xpath(custom \|\| '//…')`, `{ xpath: a ? '//…' : '//…' }`, `findElement('xpath', custom \|\| '//…')`: the string gets `android=` as `exact` and the strategy stays XPath. 2.0.0 does the same. | not measured | As above (`enclosingXpathCall`) |
| P1 | A JS/TS constant that is used as an XPath | `const X = '//…'; driver.findElement(By.xpath(X))`, in one file or two: the constant gets `android=` as `exact` and the call stays XPath. 2.0.0 does the same. | not measured | As above (`usedNames`); one fix with the base-path row below |
| P1 | Arguments of `%s` / `{}` change places | With `--loose`: `"//*[@text='{}' and @class='{}']".format(a, b)` → `className("{}").text("{}")`, the same with `%s` in `String.format`. The warning is about quotes, not about the order. 2.0.0 writes it by default. | not measured | As above (`sameArguments`) |
| P2 | Base-path constant joined in another file | A JS/TS string with no strategy call is written as `android=…` unless the same file joins its name with other text. An exported `LIST = '//…ListView'` joined in another file (`LIST + '//…'`) is still rewritten, and the joined locator breaks at runtime with no warning. | n/a (literals only) | On a user report; the fix is a first pass over all scanned JS/TS files that collects joined names |
| P2 | `matches()` on `@text` has no range-widget warning | `//*[matches(@text,'[0-9]+')]` converts with no warning, while `contains(@text,'5')` gets one. The range-widget probe evaluates the condition, and `evaluate()` returns null for `matches()`. The XPath also finds a SeekBar whose text is `50.0`; the UiSelector does not. | no (`matches(@text` 0 times) | When the range-widget probe in `lib/converter.js` is touched |
| P2 | C# `String.Format`: added braces not doubled | In a non-interpolated C# string read as a format string (`{0}`), braces the conversion adds (`[\s\S]{3}` from `string-length(@text)=3`, an escaped `\{`) are written back single. `String.Format` throws `FormatException` at runtime; the scan reported success. | no (C# 194 literals, none with `{0}`) | When the C# path of `lib/literal.js` is touched |
| P2 | `AppiumBy` / `MobileBy` used without an import | `strategy.js` `names()` checks for the bare word anywhere in the file, comments and fully qualified names included, then writes the short name. The file no longer compiles (Java) or fails with `NameError` (Python). | not checked (literals only) | When `lib/strategy.js` is touched |
| P3 | `convert()` does not know what is not an XPath | `convert('new UiSelector()…')` is `unsupported` / `invalid-xpath` and `convert('id=foo')` is `unsupported` / `no-equivalent`; the contract has `already-converted` and `not-xpath` (`ignored`) for them, and xpath-to-class-chain gives those. The scanner never passes such strings; `scripts/convert.js` of the skill sorts them out itself. | no | With the next change of `convert()` |
| P3 | Inline `(?x)` in `matches()` | `lib/regex.js` treats `(?x)` as zero width but ignores its effect, so `(?x) a?` (matches `""`) is judged non-empty and converted. Fix: throw `RegexError` on an inline `x` flag, as the converter does for the `x` flag argument. | no | When `lib/regex.js` is touched |
| P3 | C07 `@package` mutants survive | Three mutants of C07 `packageNameMatches("(?s)com\.example.*")` (unescaped dot, `(?i)`, starts → contains) survive the S mutant run: LocatorLab cannot set a node's package (the framework overwrites it), so no screen holds a second package. `DECISIONS` in `audit/device/mutants.js` records them as deferred. | n/a (screens, not literals) | When a second test app (another package) is added to the device runs |
| P3 | `spec:check` reads the newest S mutant run | `mutantRun()` in `audit/spec/check.js` takes the newest `s-mutants*.json` by date, also a partial one (`--only`, another `--out`): a committed partial run would make `spec:check` report the other cases as not run, though the full run exists. Fails loudly, nothing silent. | n/a | When a second S mutant run (another device or stack) is committed, or `check.js` is touched |
| P3 | Nested `some` / `every` that rebinds the same variable | `quantified()` replaces `$v` in the whole body, also inside an inner quantifier that binds `$v` again. | no | When `quantified()` is touched |
| P3 | Python keeps the backslash of `\$ \{ \} \/ \# \`` | `decodeLiteral` drops the backslash of these escapes for every C-escape language; Python keeps it, so `"//*[@text='\$5']"` is converted as text `$5`. From reading the code, not run. | no | When the Python path of `lib/literal.js` is touched |
| P3 | Web XPath with a class test on a named element still converts | `//button[matches(@class,'btn')]` and `//div[contains(@class,"x")] \| //span[contains(@class,"x")]` become a `classNameMatches` that matches nothing: the element-name check skips neither `matches()` nor a union of names. | no | When the union code or the class check in `lib/converter.js` is touched |
| P3 | "New capability" ignores DEPTH / TOAST | A skip probe that differs from the XPath only below the 70-level limit or by a toast is not reported (`audit/capabilities.js` needs EQUAL on every screen). | n/a | When `audit/capabilities.js` is touched |
| P3 | `generate()` in `audit/device/fuzz-screens.js` loops forever on a long absolute path | A 10-step `/hierarchy/...` XPath (`x523` of the corpus sample) never returns from `generate()`. Audit tool only, the converter is not affected. The class-chain stage-0 pilot works around it with a skeleton screen for that id. Fix: an iteration cap, or handle a long absolute path. | yes (1 literal) | When `audit/device/fuzz-screens.js` is touched |

## Possible new conversions

Conversions that the current stack makes possible and the converter does not do yet: each is here by the
maintainer's decision, with the reason. Every upstream check and device run prints this table
([audit/capabilities.js](../audit/capabilities.js)).

| Conversion | Why not now | Since |
| --- | --- | --- |
| `translate()`, `normalize-space()`, `string-length()` on `@class` → `classNameMatches` | No use for them seen: 0 of the corpus literals apply them to `@class` | 2026-12-17 |

