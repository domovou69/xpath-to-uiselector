# Changelog

Releases before 2.0.0 are described in the [GitHub releases](https://github.com/domovou69/xpath-to-uiselector/releases).

## 3.0.0

The result format, the flags and the function names are now the same as in xpath-to-class-chain and
xpath-to-android-class-chain. The `UiSelector`s themselves did not change.

### Breaking

- Node.js 24 or newer is required (2.0.0: 20).
- `--write` changes only **exact** locators. `--loose` also changes close ones (2.x wrote both by default; `--exact` is
  removed). A close locator that is not written is reported with its `UiSelector` and the code `needs-loose`.
- `--loose` no longer replaces an exact locator with a wider one: `contains(@text,"Total")` stays `textMatches(…)`. A direct
  child `//A/B` is now reported as close without the flag too.
- `--json` prints the report on stdout, in a new format ([contract/README.md](https://github.com/domovou69/xpath-to-uiselector/blob/main/contract/README.md)):
  one `records` list with line numbers.
- `--dry-run`, `--quiet`, `-V` and the default path `./tests` are removed. Without `--write` nothing is written, as before.
- A file that is not valid UTF-8 is listed in `errors`, and the exit code is 2.
- Library: `convert()` replaces `convertXpathToUiSelector()` and returns `exact` / `close` / `unsupported` / `ignored`, a
  `warnings` list and `reason: { code, message }`. `scanText()` and `scanPath()` are new. `STATUS`, `main`, `parseFlags`,
  `isLikelyXpathLocator` and the option `loose` of the converter are removed.

### Added

- The status depends on the call: `//A//B` and class patterns are exact in `findElement`, `$()`, a single-element expected
  condition and `@AndroidFindBy` on one element, because there the first element is the XPath's.

### Fixed

2.x changed these and reported success, and the test then failed at runtime. Now they are reported and left as they are:

- a string that is only a part of the call's argument: `"//…" if a else "//…"`, `"//…" || other`, `"//…" ?? other`,
  `String.format("//…", a) + "/…"`, and in JS/TS `By.xpath(a ? '//…' : '//…')`, `{ xpath: custom || '//…' }`;
- a JS/TS constant that is passed to an XPath call, `By.xpath(X)`, `{ xpath: X }`, `findElement('xpath', X)`, in the same
  file or another one of the folder;
- a JS/TS base path that is joined in another file of the folder, `LIST + '/…'`;
- `%s` and `{}` that would change places: `"//*[@text='{}' and @class='{}']".format(a, b)`.

## 2.0.0

### Breaking

- The default now targets **Appium 4** (UiAutomator2 server 11.5.0). Locators that 1.x skipped because of
  `classNameMatches` are now converted and written by `--write`, each with a warning. On **Appium 3** (server 10.x)
  `findElements` returns only some of their matches: run with `--appium3` (library: `{ appium3: true }`) to keep the
  1.x behaviour. `--exact` leaves them alone, as every conversion with a warning.

### Added

- `classNameMatches` conversions: `contains()`, `starts-with()`, `ends-with()`, `matches()` and `lower-case()` on
  `@class`; a choice of classes (`@class="A" or @class="B"`, `[self::A or self::B]`); unions of classes
  (`//a.Button | //a.ImageButton`).
- `--appium3` / `appium3: true`, also in the playground and the Claude Code skill.
- This changelog, in the package.

### Changed

- A class condition that the element name fails (`//div[contains(@class,"x")]`, a web XPath) is skipped as matching
  nothing. So is a class pattern with a space or a `-` (`contains(@class,"btn-primary")`): no Android class name has them.
- An `XCUIElementType…` class value (`@class="…"`, `[self::…]`) is reported as an iOS locator.
