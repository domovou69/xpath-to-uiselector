# xpath-to-uiselector

[![CI](https://github.com/domovou69/xpath-to-uiselector/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/domovou69/xpath-to-uiselector/actions/workflows/test.yml)
[![npm](https://img.shields.io/npm/v/xpath-to-uiselector)](https://www.npmjs.com/package/xpath-to-uiselector)

Converts Appium XPath locators in your Android tests to UiAutomator2 `UiSelector` locators
(`-android uiautomator`), and by default changes only the ones that have an exact `UiSelector`.
`UiSelector` was faster than XPath in 30 of 30 benchmark cases and has no 70-level depth limit
([benchmark](https://github.com/domovou69/appium-android-locator-benchmark)).

## Checked with

- Appium 4.0.1
- appium-uiautomator2-driver 10.1.0 / UiAutomator2 server 11.5.0
- Android 16 emulator (API 36), default driver settings

These are the versions of the Sauce Labs image `appium4-2026-11`, the stack the default targets. **On Appium 3**
(driver 8.7.0, server 10.6.6, image `appium3-2026-10`) add `--appium3`, see [Appium 3](#appium-3); every other
conversion gave the same results there ([comparison](audit/device/results/compare-appium4.md)). A quarterly [upstream watch](audit/upstream/README.md)
opens an issue when the next Sauce Labs image brings a driver or server that changes a file the conversion rules
depend on. Full environment: [docs/environment.md](docs/environment.md).

## Try it

Nothing to install. The bare command only previews; review the diff, then add `--write`.

```bash
npx xpath-to-uiselector ./tests            # preview
npx xpath-to-uiselector ./tests --write    # save it; run it on a clean git tree
npx xpath-to-uiselector ./tests --json     # the same as JSON, on stdout
```

`--write` changes the exact locators. Add `--loose` to change the close ones too. Every locator is reported as:

| Status | Meaning | Share* |
| --- | --- | --- |
| **exact** | the `UiSelector` finds the same elements in the same order; in a `findElement` call, the same element | 64 % |
| **close** | there is a `UiSelector`, with a warning that says what can differ (`//A/B` → `childSelector`); written only with `--loose` | 13 % |
| **unsupported** | left as it is, with the reason and mostly a `hint` for a rewrite by hand | 23 % |
| **ignored** | an iOS locator; left out of the percentages | |

\* of 1645 real Android XPaths, taken without the call around them.

### Appium 3

Class patterns (`contains(@class, …)`, `@class="A" or @class="B"`, `//Button | //ImageButton`) convert to
`classNameMatches`, with a warning. It is correct on Appium 4; with the UiAutomator2 server of Appium 3,
`findElements` returns only some of the matches. With `--appium3` (library: `{ appium3: true }`) they are not converted.

Or try XPaths in the [playground](https://domovou69.github.io/xpath-to-uiselector/), in the browser.

Point it at your Android Appium tests (Java, Kotlin, Python, JS/TS, C#, Ruby, JSON, YAML…). Node.js 20+, no
dependencies. The strategy call is rewritten together with the string:

```diff
- AppiumBy.xpath("(//android.widget.TextView[@content-desc='price'])[2]")
+ AppiumBy.androidUIAutomator("new UiSelector().className(\"android.widget.TextView\").description(\"price\").instance(1)")

- (AppiumBy.XPATH, '//*[@content-desc="Cart" and contains(@text, "USD")]')
+ (AppiumBy.ANDROID_UIAUTOMATOR, 'new UiSelector().description("Cart").textMatches("(?s).*USD.*")')
```

## What it does

- **Converts** what has an exact `UiSelector`: attributes, booleans, `@index`, `contains()` / `starts-with()` /
  `ends-with()` / `matches()`, `or` on one attribute, `(//X)[n]`, `(//A//B)[1]`, existence tests such as `[@text]`.
- **Reports as close** what has only a near form: `//A/B` and `//A//B` → `childSelector`, class patterns
  (`classNameMatches`, see [Appium 3](#appium-3)), runtime values. `--loose` writes these.
- **Looks at the call:** `//A//B` differs from its `UiSelector` only in `findElements`, so in `findElement` or `$()` it is
  exact.
- **Keeps the case:** `contains(@text,"Total")` becomes `textMatches("(?s).*Total.*")`, not `textContains`, which ignores
  case.
- **Leaves alone** the rest with a reason: sibling positions, `/hierarchy/…` paths, parent and sibling axes, and more.

Checked on 1645 real Android XPaths from 20 open-source projects: 77 % convert (64 % exact), and every
converted one except the 58 direct-child paths (1170 distinct XPaths, a few through edge cases of the same shape) ran on an Android emulator with **0 wrong** results. `--write` changes 49 % in
place, with `--loose` 58 %; the other converted ones have no strategy call around the string (a constant, a data file) and are only
reported, with their `UiSelector`.

## Limits

- Exact for the **default** UiAutomator2 driver settings only ([settings](docs/settings.md)).
- Web and WebView XPaths are not detected: point it at Android tests only.
- Runtime values (`%s`, `{0}`, `${x}`) that contain `"` or `\` break the `UiSelector` (warned); `(//X)[${i}]` becomes
  `instance(${i - 1})` only where the string syntax can compute it.

## Future of `UiSelector`

Google plans to [deprecate and remove](https://developer.android.com/training/testing/other-components/ui-automator-legacy#ui-automator)
`UiSelector`. No date is set; UiAutomator 2.4.1, bundled with UiAutomator2 server 11.5.0, still ships it. Appium's answer
([appium-uiautomator2-driver#812](https://github.com/appium/appium-uiautomator2-driver/issues/812), closed) is two new
strategies: `-android class chain` (driver 10.1.0+) and `-android predicate string` (10.2.0+). This converter does not
write them yet. XPath locators are not affected.

## Documentation

- [Reference](docs/reference.md): examples per language, every conversion rule, flags, JSON report, library API
- [Changelog](CHANGELOG.md): from 2.0.0; earlier versions are in the GitHub releases
- [How it works](docs/how-it-works.md): diagrams of the converter, how it was checked, and the quarterly upstream watch
- [Workflow](docs/workflow.md): how the project is kept correct when Appium changes, what each check proves, where the rules live
- [Results](docs/results.md): scores, versions checked, the [coverage report](audit/coverage-report.md)
- [Claude Code skill](.claude/skills/xpath-to-uiselector/SKILL.md): runs the converter and reviews what it cannot convert
- [Article](https://dev.to/mikhail_yesipchuk/xpath-to-android-uiselector-can-claude-55-replace-a-converter-g75) on dev.to: the converter and Claude 5.5 against it ([source](docs/articles/README.md))

iOS counterpart: [xpath-to-class-chain](https://github.com/domovou69/xpath-to-class-chain).

## License

MIT
