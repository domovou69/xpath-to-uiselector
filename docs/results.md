# Results

Checked against the UiAutomator2 server's own code first, then on an Android emulator: every expected `UiSelector`
was proven on the device before the converter was written. Method, data and what the device does not check:
[audit/coverage-report.md](../audit/coverage-report.md); the process as diagrams and the short labels of the audit
files (S, R, C, DRIFT, …): [how-it-works.md](how-it-works.md).

| | |
| --- | --- |
| Edge cases, written from the server and androidx sources | 184 of 184 correct (136 converted as expected, 48 correctly skipped; 6 of them in loose mode), 0 wrong, 0 missed (`npm run spec:score`) |
| Real-world locators, 20 open-source projects | 1170 converted XPaths (96 forms) on random and matrix screens: **0 wrong**; score 96.4 of 100, where a close match counts half. 8 more that the screen builder cannot read: 5 (unions with `@id` / `@label`, `normalize-space()`) ran on a hand-made screen with 0 wrong, one `matches()` and two class unions are covered by edge cases |
| Conversion rate | 73.3 % of 1645 Android XPath literals (exact 63.8 %); most skips have no exact `UiSelector` at all, and 344 of the 440 skips come with a rewrite hint |
| Jetpack Compose | 16 edge cases (series K) and 5 real-world forms on a Compose screen: 21 of 21 the same elements in the same order, 3 of them empty by design (K02 a tag without `testTagsAsResourceId`, K14 a row that is not composed, K12 a `Button` class node with no `TextView` below it); no converter change ([k-summary.md](../audit/device/results/k-summary.md), rules in [reference.md](reference.md#jetpack-compose)). Compose cases have their own series because the S cases are written for View screens and find nothing on a Compose one |
| Strength of the check | Edge cases: 457 of 460 deliberately wrong `UiSelector`s (mutants, 30 kinds) made from the 132 exact and close cases were caught (99.3 %); 46 more select the same elements on any real screen (equivalent), and 3 need a second app package, which the test app cannot show ([s-summary-appium4.md](../audit/device/results/s-summary-appium4.md#mutants)). Real-world locators: 99.5 % of 1718 mutants were caught by the matrix screens (before the skipped-form coverage) |
| Checked with | Appium 4.0.1, appium-uiautomator2-driver 10.1.0, UiAutomator2 server 11.5.0, androidx uiautomator 2.4.1, Android 16 emulator (API 36), default settings. With Appium 3.8.0 / driver 8.7.0 / server 10.6.6 the verdicts were the same except `classNameMatches` ([compare-appium4.md](../audit/device/results/compare-appium4.md)); with that stack the 134 edge cases and the matrix slice before the skipped-form coverage also ran on Android 17 (API 37), with the same results ([compare-api37.md](../audit/device/results/compare-api37.md)) |

Android versions older than 16, real phones and other stack versions were not checked. A quarterly job ([audit/upstream/](../audit/upstream/README.md)) opens an
issue when a new driver or server release changes a file the rules cite.

## By language (real-world locators, offline)

| Language | Literals | Exact | Close | Skip |
| --- | --- | --- | --- | --- |
| Java | 384 | 55.2 % | 2.9 % | 41.9 % |
| Kotlin | 135 | 73.3 % | 1.5 % | 25.2 % |
| Python | 646 | 64.7 % | 15.0 % | 20.3 % |
| C# | 194 | 96.4 % | 0.0 % | 3.6 % |
| TypeScript | 199 | 53.3 % | 18.6 % | 28.1 % |
| JavaScript | 87 | 29.9 % | 4.6 % | 65.5 % |

With `--loose` ([Loose mode](reference.md#loose-mode)), 76.8 % convert: 76 exact literals become close
(case-insensitive `textContains` / `textStartsWith`), and 58 skipped direct-child paths become `childSelector` (close).
The default results above do not change.

Top skip reasons: no direct-child criterion (6.7 % of all literals), absolute `/hierarchy/…` paths (4.7 %), web or
iOS attributes such as `@label` and `@id` (4.7 %). Full list: [convert-summary.md](../audit/corpus/convert-summary.md).

## Speed

Not measured here. The [benchmark](https://github.com/domovou69/appium-android-locator-benchmark) found
`UiSelector` faster than XPath in 30 of 30 cases (49 % at 100 elements, 12 % at 2000), and XPath finds nothing
deeper than 70 levels.
