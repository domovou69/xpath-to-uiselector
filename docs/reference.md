# Reference

Everything about using xpath-to-uiselector beyond the [README](../README.md): commands, flags, what the scanner
rewrites, the conversion rules, the report format and library use. Every rule cites the rows of
[`reference/`](../reference/README.md) it comes from (`SRV-…` UiAutomator2 server, `SEL-…` androidx `UiSelector`,
`XP-…` PsychoPath XPath 2.0) and has an edge case in [`audit/spec/cases.js`](../audit/spec/cases.js) that ran on the
emulator ([how it was checked](how-it-works.md#2-how-it-was-built-and-checked)).

## Install and run

```bash
npx xpath-to-uiselector ./tests            # preview, writes nothing
npx xpath-to-uiselector ./tests --write    # save it in place
npx xpath-to-uiselector ./tests --json     # the report as JSON, on stdout

npm install -g xpath-to-uiselector         # then: xpath-to-uiselector ./tests
```

Node.js 24 or newer, no dependencies. The path is one folder or one file. Without `--write` nothing is written.

| Flag | Effect |
| --- | --- |
| `--write` | Rewrite the files in place. There is no undo: run it on a clean working tree and let `git diff` be the undo. Each file is written to a temporary file and renamed over the original, so an interrupted write leaves it whole |
| `--loose` | Also change the [close](#conversion-rules) locators. By default only exact ones are changed, and a close one is reported with its `UiSelector` (`needs-loose`). An exact locator is never replaced with a wider one |
| `--appium3` | For Appium 3 (UiAutomator2 server 10.x): do not convert [class patterns](#class-patterns), whose `classNameMatches` loses elements there. Default: they are close, or exact in a `findElement` call |
| `--json` | Print the [report](#json-report) as JSON on stdout |
| `-h`, `--help` / `--version` | Help / version |

An unknown flag is an error, so a typo such as `--wirte` does not silently preview. `--exact`, `--dry-run` and `--quiet` of 2.x are gone.

Exit code: `0` done, `1` wrong arguments or a missing path, `2` some files or folders could not be read or written, or are
not valid UTF-8. They are listed as `not processed` and under `errors` in the JSON report; the rest of the tree is still
scanned. A symlink is not followed, which is not an error.

## What it scans

- **Files:** `.js .mjs .cjs .ts .mts .cts .jsx .tsx .java .kt .kts .groovy .py .rb .cs .php .json .yaml .yml .xml
  .feature .properties .txt`. Never: `node_modules .git dist build .next coverage .cache .gradle`. Symlinks are not
  followed; a file that is not valid UTF-8 is left alone.
- **Strings:** quoted literals that start with `//`, `(//` or `/hierarchy` and carry an XPath signal (a predicate, a
  dotted class name step such as `android.widget.Button`), so URLs and comments stay untouched.
- **iOS:** a literal naming `XCUIElementType…` (also as a class value or in `self::`) or under an `ios:` key of a
  dual-platform page object is `ignored`.
- **Web XPaths are not detected.** A Selenium or WebView XPath such as `//div[@id="x"]` is converted like any other.
  Point the tool at your Android tests and review the preview; revert what is not Android.

### Strategy rewrite

A converted XPath is written only together with its strategy, because a `UiSelector` passed to an XPath strategy
fails at runtime.

| Client | Before | After |
| --- | --- | --- |
| Java / Kotlin, java-client | `AppiumBy.xpath("…")`, `MobileBy.xpath("…")` | `AppiumBy.androidUIAutomator("…")`, `MobileBy.AndroidUIAutomator("…")` |
| Java / Kotlin, Selenium `By` | `By.xpath("…")` | `AppiumBy.androidUIAutomator("…")` (or `MobileBy`, or `io.appium.java_client.AppiumBy` when the file names neither) |
| Page Factory | `@AndroidFindBy(xpath = "…")`, `@AndroidBy(xpath = "…")` | `uiAutomator = "…"` |
| Python | `(AppiumBy.XPATH, '…')`, `find_element(By.XPATH, '…')`, `find_element("xpath", '…')` | `AppiumBy.ANDROID_UIAUTOMATOR`, `'-android uiautomator'` |
| C# | `MobileBy.XPath("…")`, `By.XPath("…")`, `FindElement("xpath", "…")`, `[FindsByAndroidUIAutomator(XPath = "…")]` | `MobileBy.AndroidUIAutomator("…")`, `"-android uiautomator"`, `AndroidUIAutomator = "…"` |
| Ruby | `find_element(:xpath, '…')`, `find_element(xpath: '…')` | `:uiautomator`, `uiautomator:` |
| WebdriverIO | `$('//…')`, any JS/TS string with no call around it | `$('android=new UiSelector()…')` |
| WebdriverIO protocol | `findElement('xpath', '…')` | `findElement('-android uiautomator', '…')` |

Examples, as `--write` saves them:

```diff
// Java, java-client
- @AndroidFindBy(xpath = "//android.widget.Button[@text='Sign in']")
+ @AndroidFindBy(uiAutomator = "new UiSelector().className(\"android.widget.Button\").text(\"Sign in\")")
- AppiumBy.xpath("//*[@resource-id='com.shop:id/total' and contains(@text, 'USD')]")
+ AppiumBy.androidUIAutomator("new UiSelector().resourceId(\"com.shop:id/total\").textMatches(\"(?s).*USD.*\")")

# Python
- driver.find_element(AppiumBy.XPATH, f'//*[starts-with(@text, "{name}")]')
+ driver.find_element(AppiumBy.ANDROID_UIAUTOMATOR, f'new UiSelector().textMatches("(?s)\\Q{name}\\E.*")')
!   a runtime value goes into a regex (quoted with \Q…\E): a ", a \ or \E in it breaks the UiSelector
- (AppiumBy.XPATH, '//*[@resource-id="com.shop:id/list"]//android.widget.CheckBox')
+ (AppiumBy.ANDROID_UIAUTOMATOR, 'new UiSelector().resourceId("com.shop:id/list").childSelector(new UiSelector().className("android.widget.CheckBox"))')
!   findElements returns at most one match per container

// TypeScript, WebdriverIO
- $('//android.widget.Button[ends-with(@resource-id, ":id/checkout")]')
+ $('android=new UiSelector().className("android.widget.Button").resourceIdMatches("(?s).*:id/checkout")')

// C#
- MobileBy.XPath("//*[@text=\"Pay\" or @text=\"Pay now\"]")
+ MobileBy.AndroidUIAutomator("new UiSelector().textMatches(\"Pay|Pay now\")")

# Ruby
- find_element(:xpath, '//android.widget.Switch[@checked="false"]')
+ find_element(:uiautomator, 'new UiSelector().className("android.widget.Switch").checked(false)')
```

```text
  12  close, not changed
    //*[@text='%s']
    UiSelector: new UiSelector().text("%s")
    warning: a runtime value goes into a string literal: a " or a trailing \ in it breaks the UiSelector
    no-call: no XPath call around the string: change the strategy where the string is used
  20  unsupported
    //*[@text="Saved"]/following-sibling::*
    reason: sibling axes are not converted
```

The Python examples above are close, so they are written with `--loose`.

Left as they are, with the `UiSelector` in the report: strings with no strategy call outside JS/TS
(`no-call`, e.g. a constant or a `String.format` result), data files, and calls whose client has no
UiAutomator strategy (`call-not-supported`, `client-not-supported` for PHP): Selenium `@FindBy(xpath = …)`, `How.XPATH`,
`findElementByXPath(…)`, `find_element_by_xpath(…)`, CodeceptJS `{ xpath: … }`, selenium-webdriver `By.xpath`,
appium_lib `xpath(…)`, PHP `WebDriverBy::xpath`.

The string must also be the whole locator. Left alone too:

- a string that is only a part of the call's argument, in any language: `"//…" if a else "//…"`, `"//…" || other`,
  `"//…" ?? other`, `By.xpath(a ? '//…' : '//…')`, `{ xpath: custom || '//…' }` (`call-not-supported`). Formatting is
  fine: `"//…" % name`, `"//…".format(name)`, `String.format("//…", name)`. With more text after it,
  `String.format("//…", name) + "/…"`, it is `unsupported` (`unreadable-string`);
- a JS/TS constant that is passed to an XPath call: `By.xpath(X)`, `{ xpath: X }`, `findElement('xpath', L.save)` (`no-call`);
- a JS/TS constant that is joined with other text, `LIST + '/…'`, `` `${LIST}/…` ``: a base path, not a whole selector
  (`no-call`).

Constants are looked up by name in all JS/TS files of the scanned folder, so scan the folder, not one file. Two constants
with the same name are not told apart: if one of them is passed to `By.xpath`, both are left alone.

### The status depends on the call

Some conversions differ from the XPath only in `findElements`: `//A//B` and [class patterns](#class-patterns). Where the
call uses the first element, they are **exact** and are written without `--loose`:

- `driver.findElement(…)`, `find_element`, `FindElement`, WebdriverIO `$(…)`;
- the expected conditions that call `findElement` once, such as `visibilityOfElementLocated`;
- `@AndroidFindBy` on one element (not on a `List`, not two of them on one field, not in a `Widget`).

They stay **close** in `findElements` and `$$`, in a constant, in a call the tool does not know, and in a search that can start
from an element (`row.findElement(…)`). `call` in the report is the search the tool saw.

### Literals and runtime values

The scanner reads the literal as the language does (backslash escapes, Python raw strings, C# verbatim `@"…"`,
JSON) and writes the `UiSelector` back with the same quotes and escapes. If the result cannot be written in that
kind of literal, the file is left alone (`string-not-writable`). The same goes for `%s` and `{}` when the `UiSelector` needs
them in another order (`className` comes before `text`), because each takes the next argument; `%1$s` and `{0}` can move.

Runtime parts are kept: `String.format` `%s` / `%d` / `%1$s`, `{0}` / `{name}` (C#, Python `format`, f-strings),
`${x}` / `$x` (JS, Kotlin, Groovy), `#{x}` (Ruby), and concatenation `"…" + x + "…"` when the pieces join inside
one predicate value. A runtime part in a value gets a warning: in a plain criterion a value with `"` or a trailing
`\` breaks the `UiSelector`; in a regex criterion it is quoted with `\Q…\E`, and a value with `"`, `\` or `\E`
breaks it. A runtime part outside a string literal (`[@index=" + i + "]` with a bare number, a class name, an
attribute name) is a skip.

## Conversion rules

**Exact** means the `UiSelector` finds the same elements in the same order as the XPath, at the default settings.
**Close** can find something else, and `warnings` say what; [the call](#the-status-depends-on-the-call) can make it exact.
**Unsupported** leaves the XPath as it is, with a `reason`. The class in the tables is the one for `findElements`.

### Steps and attributes

| XPath | UiSelector | Class | Rows |
| --- | --- | --- | --- |
| `//android.widget.Button`, `//*[@class="…"]` | `className("android.widget.Button")` | exact | SEL-01, SRV-03 |
| `//*` | `new UiSelector()` | exact: the page source root is never returned | SRV-02 |
| `//android.view.View` | `className("android.view.View")` | close: nodes without a class name are also `android.view.View` in the page source | SRV-03 |
| `@text="v"` | `text("v")` | exact | SEL-01 |
| `@content-desc="v"` | `description("v")` | exact; `@content-desc=""` → `description("")` | SEL-01, SRV-08 |
| `@resource-id="v"` | `resourceId("v")` | exact; a short id matches only a short id on both sides | SEL-01, SRV-07 |
| `@package="v"` | `packageName("v")` | exact | SEL-01, SRV-08 |
| `@checked`, `@checkable`, `@clickable`, `@enabled`, `@focusable`, `@focused`, `@long-clickable`, `@scrollable`, `@selected` `="true"/"false"`, `=true()` | `checked(true)` … | exact | SEL-04, SRV-09 |
| `not(@checked="true")` | `checked(false)` | exact | SRV-09 |
| `@index="2"`, `@index=2` | `index(2)` | exact: both count every child, invisible ones included | SEL-09, SRV-10 |
| `.//X`, `/hierarchy//X`, `//descendant::X` | as `//X` | exact | SRV-02, XP-01 |
| `[a][b]`, `[a and b]` | criteria in the order the XPath names them | exact | SEL-01 |
| `[@text]`, `[@checked]` (any of the nine booleans), `[@index]` | dropped | exact: written on every element, so always true | SRV-05, SRV-09, SRV-10 |
| `contains(@a,"")`, `starts-with(@a,"")`, `ends-with(@a,"")` | dropped | exact: true for every element | XP-02 |
| `@displayed="true"` | dropped | close: with the default settings the page source lists only displayed elements; with `allowInvisibleElements` on, the XPath leaves hidden elements out and the `UiSelector` does not. `@displayed="false"` matches nothing: skipped | SRV-11, SRV-12 |
| a union branch or an `or` side on a web or iOS attribute (`//*[@resource-id="a"] \| //*[@id="a"]`) | dropped | exact: the Android page source never has the attribute, so that branch matches nothing | XP-09 |
| `[@content-desc]`, `[@package]` | `descriptionMatches("(?s).*")`, `packageNameMatches("(?s).*")` | exact: written when non-null, `""` included | SRV-04, SRV-08 |
| `[@resource-id]`, `[@resource-id!=""]`, `[@content-desc!=""]` | `resourceIdMatches("(?s).+")`, `descriptionMatches("(?s).+")` | exact; an existence test next to another test on the same attribute is dropped | SRV-04, SRV-07 |
| `[@text!=""]` | `textMatches("(?s).+")` | close: a range widget (SeekBar, ProgressBar) has a text only in the page source, so the XPath also finds it | SRV-05, SRV-06 |
| `contains` / `starts-with` / `ends-with` on `@text` with a literal that can be part of a number (`"1.5"`, `"21"`, `".0"`) | `textMatches(…)` | close: same reason, a range widget at 1.5 or 21.5 has that text in the page source | SRV-06 |

Output order: `className`, `classNameMatches`, then the criteria in XPath order, then `instance`, then `childSelector`.

### Class patterns

A test on `@class` other than one `=`, and a choice between classes, becomes `classNameMatches`, one regex for the
whole value as below (SEL-03). Every one is **close**, with a warning: it is correct with the UiAutomator2 server
11.5.0 (Appium 4), and with 10.6.6 (Appium 3) `findElements` returns only some of the matches (SRV-33; the version
between that fixed it was not checked). The first element is right on both. `--appium3` / `{ appium3: true }` converts none
of them.

| XPath | UiSelector |
| --- | --- |
| `contains(@class,"Button")` | `classNameMatches("(?s).*Button.*")` |
| `starts-with(@class,…)`, `ends-with(@class,…)`, `matches(@class,…)`, `lower-case(@class)` | the same regex forms as on `@text` |
| `@class="A" or @class="B"`, `@class=("A","B")`, `[self::A or self::B]` | `classNameMatches("A\|B")` |
| `//a.Button \| //a.ImageButton`, with the same other tests | `classNameMatches("a\.Button\|a\.ImageButton")` |
| `//a.ImageButton[contains(@class,"Button")]` | `className("a.ImageButton").classNameMatches("(?s).*Button.*")` |
| `//div[contains(@class,"x")]` | skipped: the element name fails the test, so the XPath matches nothing (a web XPath) |
| `//*[contains(@class,"btn-primary")]`, a class with a space or a `-` | skipped: no Android class name has them (a web class) |

`[@class]`, `not(contains(@class,…))` and `translate()`, `normalize-space()`, `string-length()` on `@class` are
skipped.

### String functions and regexes

`textContains`, `textStartsWith`, `descriptionContains`, `descriptionStartsWith` are **case-insensitive** (SEL-02),
XPath's `contains()` and `starts-with()` are not, so they appear only in
[loose forms](#loose-forms). String functions become a `…Matches`
regex (`textMatches`, `descriptionMatches`, `resourceIdMatches`, `packageNameMatches`), which must match the
whole value (SEL-03). Every regex metacharacter of the value is escaped; `(?s)` leads a regex that adds `.*`, so it
also crosses line breaks.

| XPath | UiSelector | Class | Rows |
| --- | --- | --- | --- |
| `contains(@text,"Total")` | `textMatches("(?s).*Total.*")` | exact | XP-02, SEL-03 |
| `starts-with(@text,"Total")` | `textMatches("(?s)Total.*")` | exact | XP-02 |
| `ends-with(@text,"USD")` (XPath 2.0) | `textMatches("(?s).*USD")` | exact | XP-02 |
| `@text="A" or @text="B"`, `@text=("A","B")`, `//*[@text="A"] \| //*[@text="B"]` | `textMatches("A\|B")` | exact | SEL-03, XP-06, XP-09 |
| two tests on one attribute: `contains(@text,"a") and contains(@text,"b")` | `textMatches("(?s)(?=.*a)(?=.*b).*")` | exact: one criterion per attribute, so lookaheads | SEL-05 |
| `matches(@text,"Total: \d+")` | `textMatches("(?d)(?s:.*)(?-s:Total: \d+)(?s:.*)")` | exact: PsychoPath's `find()` with `UNIX_LINES`, as a whole-string match; `.` stays off line breaks unless the `s` flag is given | XP-03, SEL-03 |
| `matches(@text,"^Total: \d+$")` | `textMatches("(?d)Total: \d+\n?")` | exact: anchored at both ends, `find()` is a whole-string match of the inside, and `$` also matches before a final `\n`; the `(?-s:…)` group stays only when the inside has a `.`; not with a `\|` outside a group or the `m` flag | XP-03, SEL-03 |
| `matches(@text,"total","i")` | `(?i-s:total)` inside the same wrapper | exact: ASCII case folding, as PsychoPath | XP-04 |
| `lower-case(@text)="ok"`, `contains(lower-case(@text),"ok")` | `textMatches("(?i)ok")`, `textMatches("(?s)(?i).*ok.*")` | close: ICU `(?i)` folds Unicode letters as `lower-case()` does; one-to-many folds (`İ`, `ß`) are not checked | XP-05 |
| `concat("Tot","al")` as a value | `text("Total")` | exact: folded | XP-01 |
| `normalize-space(@text)="To tal"` | `textMatches("[ \t\n\r]*To[ \t\n\r]+tal[ \t\n\r]*")` | exact: XML whitespace around the value and for each space in it; a value with leading, trailing or repeated whitespace matches nothing and is skipped | XP-10 |
| `string-length(@text)=5` | `textMatches("[\s\S]{5}")` | close on `@text` from 3 characters on (a range widget's value text such as `"10.25"`), exact below that and on the other attributes; one code point each, as XPath counts | XP-10, SRV-06 |
| `translate(@text,"ABC…Z","abc…z")="ok"` | `textMatches("[oO][kK]")` | exact: each character of the value as the class of the characters `translate()` maps to it, deleted characters as `[…]*` between them; the Kelvin sign is none of them | XP-05 |
| `if (C) then true() else false()`, `some $v in @a satisfies $v="OK"` | as `C`, as `@a="OK"` | exact; `then false() else true()` → `not(C)`; `every` is skipped (true without the attribute) | XP-11 |
| `@text eq "OK"` (XPath 2.0) | `text("OK")` | exact | XP-01 |

### Quotes and backslashes in values

The server's string literal unescapes only `\"`; a backslash stays as written, and a value ending in `\` cannot be
written (SRV-23). A value with `"` or `\` is therefore written as a regex with `\x22` / `\x5c`:

| XPath | UiSelector |
| --- | --- |
| `//*[@text='Say "hi"']` | `textMatches("Say \x22hi\x22")` |
| `//*[@text="C:\Temp\"]` | `textMatches("C:\x5cTemp\x5c")` |
| `//*[@text="a""b"]` (XPath 2.0 doubled quote) | `textMatches("a\x22b")` |
| `//*[@text="Price: $5"]`, `"%s"`, `"${name}"`, non-ASCII, a real line break | plain `text(…)`, value as is |

### Positions and paths

| XPath | UiSelector | Class | Rows |
| --- | --- | --- | --- |
| `(//X)[n]`, `(//X)[position()=n]` | `….instance(n-1)` | exact: `UiSelector` counts in pre-order, as XPath's document order, with the same visibility rule; `findElements` returns that one element | SEL-06, SEL-07, SEL-10, SRV-31 |
| `//A//B`, `//A/descendant::B` | `A.childSelector(B)` | close: the first element is the XPath's, but `findElements` returns at most one B per matched A | SEL-11 |
| `(//A//B)[1]`, `(//A/descendant::B)[1]` | `A.instance(0).childSelector(B.instance(0))` | exact: the first A that has a B, and its first B, is the first B in document order; `instance(0)` on A changes nothing in matching but makes `findElements` return one element (the server looks for `instance` only on the outer selector) | SEL-14, SRV-35 |

### Runtime values outside a literal

A runtime value standing alone where a name or a number goes. All three are close, with a warning that the value
must have the right shape.

| XPath | UiSelector | Note | Rows |
| --- | --- | --- | --- |
| `//${cls}[@text="OK"]`, `"//" + cls + "[…]"` | `className("${cls}").text("OK")` | the value must be the full class name | SRV-03 |
| `//X[@index='$i']` | `index($i)` | the value must be a whole number | SEL-09 |
| `(//X)[${i}]` | `instance(${i - 1})` | the host expression is rewritten minus one (`${this.index + 1}` → `${this.index}`) where the string syntax computes it: JS/TS `${}`, Kotlin `$i` / `${}`, Ruby `#{}`, Python f-strings, C# `$"{}"`. With `%d`, `.format()` or concatenation it is skipped with a hint | SEL-10 |

### Unsupported, with the reason

| XPath | Why | Rows |
| --- | --- | --- |
| `//X[n]` (position among siblings), `last()`, `position()<3` | `UiSelector` has no sibling position | SEL-13, XP-08 |
| `(//A//B)[n]` with n ≥ 2, `(//A)[n]//B` | `UiSelector` counts `instance` within each container, so it agrees only when one A matches; `A.instance(n-1).childSelector(B)` returns one B and goes on to the next A | SEL-14 |
| `/hierarchy/…/X` (absolute path from Appium Inspector), `//hierarchy` | Absolute from the page source root; the root is not an element on screen | SRV-02 |
| `[.//B]`, `..`, `parent::`, `ancestor::`, `following-sibling::`, `preceding-sibling::` | No has-descendant filter; parent and sibling axes are not converted (`fromParent` searches the parent's whole subtree) | SEL-12, SEL-13 |
| `not(contains(@text,…))`, `@text!="x"` | No negation for strings | SEL-13 |
| `@text="A" or @content-desc="A"`, `@checked="true" or @selected="true"`, unions of different attributes or paths | No `or` across criteria (statements joined with `;` are deduplicated in statement order, not document order) | SEL-13, SRV-21 |
| [class patterns](#class-patterns), with `--appium3` | `classNameMatches` makes `findElements` iterate `index(i)` instead of `instance(i)` and loses elements on Appium 3 | SRV-33 |
| `upper-case()` | It does not fold the Kelvin sign; `(?i)` does | XP-05 |
| `@text=""`, `string-length(@text)=0`, a test that holds for `""` | Every element without text has `text=""` in the page source; `text("")` needs a non-null text | SRV-05 |
| `@resource-id=""`, `@checked="TRUE"`, `@index="02"`, `@text="A" and @text="B"` | The XPath matches nothing (or always the same), so there is nothing to convert | SRV-07, SRV-09, SRV-10 |
| `@text="50.0"` (float-shaped) | A range widget's text in the page source is its value, not `getText()` | SRV-06 |
| `@text=1` (number) | A numeric comparison casts every text to a number: it fails on non-numeric text and also matches `1.0` | XP-06 |
| `text()`, `contains(text(),…)` | The page source has no text nodes | XP-07 |
| `@bounds`, `@password`, `@hint`, `@a11y-…` and ~40 more | No `UiSelector` criterion | SRV-11 |
| `@name`, `@resourceId`, `@contentDescription` | Aliases of `getAttribute`, not page source attributes: the XPath matches nothing | SRV-11 |
| `@label`, `@value`, `@id`, `@type`, `data-*`, `aria-*` … | Web or iOS attributes: the Android page source has none (a reason, not a filter; in a union or an `or` with Android tests the branch drops out) | SRV-11 |
| `//android.widget.Toast` | Toasts exist only in the page source | SRV-13 |
| `//com.app.Outer$Inner` | The XPath parser rejects `$` in a name test | SRV-03 |
| control characters in a value | Replaced in the page source | SRV-14 |
| `normalize-space()` without an argument, `substring()`, `every`, `if` with other branches than `true()` / `false()`, variables outside `some`, `matches()` with the `x` flag or an invalid flag | No `UiSelector` form, or the XPath itself fails | XP-01, XP-03, XP-11 |
| `matches()` with a pattern that matches `""` | XPath also matches elements without the attribute | XP-03 |
| syntax errors, anything outside the parser's whitelist | `not a valid XPath` / no `UiSelector` form | SRV-01 |

Most of them carry a `hint` (in the console and in the JSON report): how to rewrite the locator by hand, and how the
nearest `UiSelector` form differs. For example, `//X[n]` → `(//X)[n]`
counts over the whole screen; `X/..//Y` → `X.fromParent(Y)` searches the parent's whole subtree; `/hierarchy/…` →
locate the element by its resource id, text or content description; `text()` → `@text`; `@resourceId` →
`@resource-id`; an `or` across attributes → one lookup per side.

The full list of skip reasons with their frequencies on real projects: [convert-summary.md](../audit/corpus/convert-summary.md).

## Loose forms

An XPath with no exact and no other close `UiSelector` can still have a wider one. `convert()` returns it as close, and
`--loose` writes it. An XPath that converts without them never gets a loose form.

| XPath | Loose form | How it is wider |
| --- | --- | --- |
| `//A/B` | `A.childSelector(B)` | any descendant B, not only a direct child, so the first element can differ too; one match per container with `findElements` |
| in such a path: `contains(@text,"Total")`, `starts-with(@text,"Tot")`, the same on `@content-desc` | `textContains("Total")`, `textStartsWith("Tot")`, `descriptionContains(…)`, `descriptionStartsWith(…)` | ignores case: also finds "TOTAL" |
| in such a path: `translate(@text,"A…Z","a…z")="ok"` | `textMatches("(?i)ok")` | also folds non-ASCII letters and the Kelvin sign |

A direct child with a sibling position (`//A/B[2]`) and absolute `/hierarchy/…` paths have no loose form. Loose forms raise
the share of converted real-world locators from 73.3 % to 76.8 %
([convert-summary.md](../audit/corpus/convert-summary.md#with---loose)).

## What the device showed

Two XPath gaps, both documented, not failures: XPath finds nothing below level 70 of the page source
(`snapshotMaxDepth`) while `UiSelector` does (SRV-12, SEL-08), so a converted locator can find **more** on very
deep screens; and the XPath also finds a toast while it is in the page source (SRV-13). Neither finds invisible
elements at the default settings (SRV-12, SEL-07). Details: [coverage-report.md](../audit/coverage-report.md).

## Jetpack Compose

Checked on a Compose screen (16 Compose cases and 5 real-world forms, 21 of 21 the same elements in the same order,
no converter change; [k-summary.md](../audit/device/results/k-summary.md)). What holds there:

- **At the default settings, `testTag` is a `resource-id` only with `testTagsAsResourceId`** (the driver setting `mapTestTagToResourceId`, off by default, does the same from outside: [settings.md](settings.md)). The app sets it once, high in the tree
  (`Modifier.semantics { testTagsAsResourceId = true }`); below it every `testTag` is the `resource-id`, with no package
  prefix (`"tagged_text"`, not `com.app:id/tagged_text`). Without it the tag is not in the page source, so an XPath
  on it finds nothing, and neither does the converted `resourceId(...)`.
- **A Button is not an `android.widget.Button` with a text.** A clickable `Row` or a `Button` is one clickable
  `android.view.View` node (text `""`, the `testTag` as `resource-id`); the `Text` inside is a `TextView` node below
  it, and a `Button` adds an empty `android.widget.Button` node next to that `TextView`, not above it.
  The `Button` node's text is empty (K09), so `//android.widget.Button[@text="OK"]` finds nothing on Compose, and
  `//android.widget.Button//android.widget.TextView` finds nothing with the XPath and with the converted `UiSelector` alike (K12). Use the `TextView` (`@text`) or the
  `testTag`. The text of a merged `Row` stays on its children (`First`, `Second`), never joined on the `Row`.
- **`contentDescription` is `content-desc`** on any node (a `Box` is an `android.view.View`); a `Text` keeps both its
  text and its description.
- **Only what is composed and in view is in the page source.** A `LazyColumn` composes the rows near the viewport; a
  scrollable `Column` lists only the texts inside it that are in view. A row that is not composed (`Item 20`) or a text
  scrolled out of the box is found by neither side. A row cut by the list is still listed and counted
  (`(//*[@resource-id="item"])[5]` and `instance(4)` agree).
- **No node has a null class here**, so `android.view.View` converts (close, warned) but both sides agree.
- Repeated `testTag`s (list rows) behave like repeated ids on Views: `findElements` returns all of them in screen order,
  and `//*[@resource-id="item"]//android.widget.TextView` gives one `TextView` per row on both sides.

## Limits

- **Default driver settings only.** `enforceXPath1`, `allowInvisibleElements`, `ignoreUnimportantViews`,
  `enableMultiWindows`, `snapshotMaxDepth`, `normalizeTagNames` and others change what XPath sees, so a conversion
  that is exact with the defaults may not be. Every setting with its default: [settings.md](settings.md).
- **XPath 2.0 is assumed.** The server evaluates XPath with PsychoPath (XPath 2.0) unless `enforceXPath1` is on. In
  XPath 1.0 mode `ends-with()`, `matches()`, `lower-case()` and sequences fail as XPath, but their conversions still
  work as `UiSelector`.
- **Web and WebView XPaths** are the user's responsibility: they are converted like Android ones.
- **Runtime values** with `"` or `\` break the `UiSelector` (warned); a runtime class name, index or position must
  have the right shape (warned).
- **Versions:** checked with Appium 4.0.1, appium-uiautomator2-driver 10.1.0, UiAutomator2 server 11.5.0 on an
  Android 16 emulator. With Appium 3.8.0, driver 8.7.0, server 10.6.6 the results were the same except
  `classNameMatches`: use `--appium3` there ([environment.md](environment.md)).

## JSON report

`--json` prints the report on stdout. The format is shared with xpath-to-class-chain and xpath-to-android-class-chain:
[contract/README.md](../contract/README.md) has every status and code, [report.schema.json](../contract/report.schema.json)
the JSON Schema.

```json
{
  "format": 1,
  "tool": "xpath-to-uiselector",
  "version": "3.0.0",
  "mode": "preview",
  "options": { "loose": false, "appium3": false },
  "files": 2,
  "summary": { "exact": 1, "close": 1, "unsupported": 1, "ignored": 0, "edits": 1, "blocked": 1 },
  "records": [
    { "file": "LoginPage.java", "line": 12, "xpath": "//*[@text='OK']", "status": "exact",
      "strategy": "-android uiautomator", "locator": "new UiSelector().text(\"OK\")", "warnings": [], "call": "findElement",
      "edit": { "string": "\"new UiSelector().text(\\\"OK\\\")\"",
                "call": { "from": "AppiumBy.xpath", "to": "AppiumBy.androidUIAutomator" } } },
    { "file": "LoginPage.java", "line": 20, "xpath": "//*[@text='OK'][2]", "status": "unsupported",
      "reason": { "code": "no-equivalent", "message": "a position among siblings has no UiSelector form" },
      "hint": "(//X)[n] counts over the whole screen and converts to instance(n-1); …" },
    { "file": "test_cart.py", "line": 7, "xpath": "//*[@resource-id=\"com.shop:id/list\"]//android.widget.CheckBox",
      "status": "close", "strategy": "-android uiautomator",
      "locator": "new UiSelector().resourceId(\"com.shop:id/list\").childSelector(new UiSelector().className(\"android.widget.CheckBox\"))",
      "warnings": ["findElements returns at most one match per container"], "call": "find_elements",
      "blocked": { "code": "needs-loose", "message": "close: the UiSelector can differ from the XPath; add --loose to write it" } }
  ],
  "errors": []
}
```

| `blocked` | Why the file is left alone |
| --- | --- |
| `no-call` | no XPath call around the string: a constant, a data file, a JS/TS constant that is passed to an XPath call or joined with other text |
| `call-not-supported` | the call has no UiAutomator form, such as `@FindBy(xpath = …)` or `findElementByXPath`, or the string is only a part of its argument (`"//…" if a else "//…"`) |
| `client-not-supported` | PHP calls are not rewritten |
| `string-not-writable` | the `UiSelector` cannot be written in this kind of string, or needs `%s` / `{}` in another order |
| `needs-loose` | the locator is close and `--loose` is off; nothing else is in the way |

## Library

```js
const { convert, scanText, scanPath } = require('xpath-to-uiselector');

convert('(//android.widget.Button[@enabled="true"])[3]');
// { status: 'exact', strategy: '-android uiautomator', warnings: [], findElement: true,
//   locator: 'new UiSelector().className("android.widget.Button").enabled(true).instance(2)' }

convert('//android.widget.ListView//android.widget.TextView');
// { status: 'close', …, warnings: ['findElements returns at most one match per container'], findElement: true }
// findElement: the first element is still the right one

convert('//*[contains(@class,"Button")]', { appium3: true });
// { status: 'unsupported', reason: { code: 'no-equivalent', message: 'classNameMatches makes findElements …' }, hint: … }

scanText(source, '.java', { loose: true });       // { records, output }: output is the text after the changes
scanPath('./tests', { write: true, loose: true }); // the report above; writes nothing without `write`
```

`locator` is the bare `UiSelector` (no `android=` prefix and no source-language escaping). TypeScript declarations:
[xpath-to-uiselector.d.ts](../xpath-to-uiselector.d.ts).

## Tests

```bash
npm test               # unit tests: converter, scanner, strategy rewrite, literals per language, CLI, report contract
npm run spec:check     # every reference row has an edge case
npm run spec:score     # the converter against every edge case; exit 1 on a wrong or missed answer
npm run corpus:convert # the real-world locators, offline (audit/corpus/convert-summary.md)
```

The device runs need an emulator and the local Appium (devDependencies): [audit/device/README.md](../audit/device/README.md).

## Claude Code skill

[`.claude/skills/xpath-to-uiselector/`](../.claude/skills/xpath-to-uiselector/SKILL.md) wraps the converter for
Claude Code. It runs the converter first (`scripts/convert.js`, read-only JSON), uses its `UiSelector`s as they are,
then explains each locator it cannot convert and suggests a fix: a resource id or content description in the app, a different
single `UiSelector`, two lookups in test code, or keeping the XPath. To use it in another project, copy the folder to
`~/.claude/skills/` and install the package (`npm i -g xpath-to-uiselector`), or set `XPATH_TO_UISELECTOR_HOME` to a
clone of this repository.
