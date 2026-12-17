# Changelog

Releases before 2.0.0 are described in the [GitHub releases](https://github.com/domovou69/xpath-to-uiselector/releases).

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
