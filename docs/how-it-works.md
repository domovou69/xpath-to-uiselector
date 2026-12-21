# How it works

Three pictures: what the converter does with your files, how its rules were built and checked, and how the project
notices when a new Appium driver changes something the rules depend on. The terms used in the audit files are
listed at the end.

How the project is maintained over time (watch, analyse, check, review, release): [workflow.md](workflow.md).

## 1. What the converter does

```mermaid
flowchart TD
  files["Your test files<br/>Java, Kotlin, Python, JS/TS, C#, Ruby, data files"] --> find["Find quoted strings<br/>that look like an XPath"]
  find --> parse["Parse the XPath"]
  parse --> rules{"Conversion rules"}
  rules -->|exact| exact["UiSelector"]
  rules -->|close| close["UiSelector + warning"]
  rules -->|unsupported| skip["Leave the XPath<br/>report the reason"]
  exact --> call{"XPath strategy call<br/>around the string?"}
  close --> call
  call -->|"yes, or a JS/TS string"| write["Rewrite the string and the call<br/>preview, or save with --write<br/>close ones only with --loose"]
  call -->|no| report["Leave the file<br/>report the UiSelector to use"]
```

- **Exact:** the `UiSelector` finds the same elements in the same order as the XPath.
- **Close:** it can find something else, and the warning says what. Some differ only in the list (`//A//B` →
  `childSelector`), so in a `findElement` call they are exact. Written only with `--loose`.
- **Unsupported** (a skip in the edge cases): no `UiSelector`, such as a sibling position `//X[2]`.
- The string and its strategy call change together (`AppiumBy.xpath` → `AppiumBy.androidUIAutomator`), because a
  `UiSelector` passed to an XPath strategy fails at runtime. A JS/TS string with no call becomes
  `android=new UiSelector()…` (WebdriverIO). Anything else is only reported.

Every rule: [reference.md](reference.md).

## 2. How it was built and checked

The order was: facts first, expected answers proven on a device second, the converter last. Then real locators and
deliberately wrong answers tested the checks themselves.

```mermaid
flowchart TD
  ref["1 Reference rows<br/>facts from the server and androidx sources"] --> edge["2 Edge cases<br/>XPath + expected UiSelector per rule"]
  edge --> emu["3 Emulator<br/>run both, compare the elements"]
  emu -->|"device disagrees:<br/>correct the case"| edge
  emu --> conv["4 Converter<br/>written last, must pass every edge case"]
  conv --> corpus["5 Real-world locators<br/>1645 XPaths from 20 projects"]
  corpus --> screens["6 Random and matrix screens<br/>every converted XPath on the emulator"]
  screens --> mutants["7 Mutants<br/>wrong UiSelectors: are they caught?"]
  mutants -->|"too few caught:<br/>stronger screens"| screens
  screens -->|"wrong result"| fix["8 Fix the converter"]
  mutants -->|"shows a real bug"| fix
  fix -->|"new edge case,<br/>run all again"| edge
```

1. **Reference rows** ([reference/](../reference/README.md)): what the UiAutomator2 server, androidx `UiSelector` and
   the XPath engine actually do, with the source file and line at pinned versions.
2. **Edge cases** ([audit/spec/cases.js](../audit/spec/cases.js)): at least one XPath per reference row, with its
   class (exact, close, unsupported) and a hand-written expected `UiSelector`. 183 cases, 5 of them for the loose side.
3. **Emulator** ([audit/device/](../audit/device/README.md)): every edge case ran on an Android emulator before the
   converter existed; `findElements` by XPath and by `UiSelector`, the two element lists compared. Where the device
   disagreed, the case was corrected (for example, `//*` turned out exact).
4. **Converter**: written last, against the edge cases (`npm run spec:score` fails on any wrong answer).
5. **Real-world locators** ([audit/corpus/](../audit/corpus/sources.md)): XPath literals from 20 open-source
   Appium projects, converted offline.
6. **Screens**: every converted XPath ran on random screens built from its own values, then on a matrix screen that
   breaks each condition in every way that applies.
7. **Mutants**: deliberately wrong `UiSelector`s, the kind of mistake a converter makes. The random screens caught
   only 62 % of them, so the matrix screens were added: 99.5 % caught. A surviving mutant also exposed a real bug
   (`textMatches` crosses line breaks), which became edge case H11.
8. **Fix**: a fix comes with a new edge case, and everything runs again.

Results: [results.md](results.md). Method and limits: [coverage report](../audit/coverage-report.md).

## 3. Quarterly upstream watch

The rules are exact for one driver and server version. A scheduled job notices when a new release changes a file
the rules cite. It runs once a quarter, a week after the Sauce Labs Appium image release, and looks at the driver
in that image, the stack widely in use. No LLM is involved: any change to a watched file opens an issue.

```mermaid
flowchart TD
  job["Quarterly job"] --> latest["Driver of the newest<br/>Sauce Labs image<br/>and the server it pins"]
  latest --> cmp{"Watched files changed<br/>since the checked versions?"}
  cmp -->|no| idle["Nothing to do"]
  cmp -->|"yes, or a release<br/>cannot be compared"| issue["GitHub issue<br/>changes + the rules that cite them"]
  issue --> recheck["Re-check<br/>read the changes, run the edge cases<br/>and the fuzz on the emulator"]
  recheck -->|"a rule changed"| fix["Fix the converter"]
  recheck -->|"still the same"| update["Update checked<br/>and the docs"]
  fix --> update
  update -.->|"next quarter compares from here"| cmp
```

`checked` is a field in [audit/upstream.json](../audit/upstream.json). The same job also follows tracked upstream
issues, such as [appium-uiautomator2-driver#812](https://github.com/appium/appium-uiautomator2-driver/issues/812)
on the removal of `UiSelector`: each run logs their status and what you need to do, and a new comment or a state
change opens an issue.

A new release can also make a skipped conversion possible. Each one is the maintainer's decision: implement it, or
record it under "Possible new conversions" in [known-issues.md](known-issues.md), which every check and device run
prints. A device run fails when the naive `UiSelector` of a skip case starts to agree with its XPath and no decision
is recorded. Details: [audit/upstream/](../audit/upstream/README.md).

## Terms

The audit scripts and the summaries they generate use short labels. In the docs they have plain names:

| Label in generated files | Plain name | Meaning |
| --- | --- | --- |
| S | edge cases | XPaths written from the reference rows, each with its expected answer ([cases.js](../audit/spec/cases.js)) |
| K | Compose cases | XPaths for the Jetpack Compose screen with their expected answer; the S cases are written for View screens and find nothing on it |
| R | real-world locators | XPath literals from 20 open-source projects; also the score over them |
| C | conversion rate | converted / all Android XPath literals of the real-world locators |
| CORRECT | correct | exact: the expected `UiSelector`; close: the expected one with its warning; on the device: the same elements in the same order |
| CORRECT-SKIP | correctly skipped | skipped where the edge case expects a skip |
| DRIFT | close match | a close form whose first element agrees with the XPath's; counts 0.5 in a score |
| WRONG | wrong | a conversion that finds other elements, or one that should have been skipped |
| GAP | missed | skipped where an exact or close conversion was expected |
| VACUOUS | nothing matched | neither locator found anything on the item's own screen, so the run proves nothing |
| CONFIRMED | confirmed | an edge case whose expected `UiSelector` matched the XPath on every device screen |
| DIFFERS | differs as warned | a close form that returned a different list, in the way its warning says |
| xpath only | xpath only | a skip case on the device: there is no `UiSelector` to compare, so only the XPath runs |
| mutant | mutant | a deliberately wrong `UiSelector`; "killed" means the check caught it |

Scores: edge cases = 100 × (correct + correctly skipped + 0.5 × close match) / cases; real-world =
100 × (correct + 0.5 × close match) / converted XPaths. A close form scores 0.5 even when it always agrees.
