---
name: xpath-to-uiselector
description: Deterministic XPath to Android UiSelector converter for Appium (UiAutomator2), with review of the locators it cannot convert exactly. Use when the user asks to "convert xpath to uiselector", "migrate android locators to uiautomator", "replace xpath with -android uiautomator", "speed up android locators", or otherwise wants Appium Android XPath locators replaced by UiSelector locators.
---

# XPath → Android UiSelector

Converts Appium Android XPath locators to `UiSelector` locators (`-android uiautomator`). A deterministic engine
converts first; you review only what it cannot convert exactly.

## Scope

- Output **only** `new UiSelector()…` locators, used with the client's UiAutomator strategy
  (`AppiumBy.androidUIAutomator`, `AppiumBy.ANDROID_UIAUTOMATOR`, `android=` in WebdriverIO, …).
- Never emit `textContains`, `textStartsWith`, `descriptionContains`, `descriptionStartsWith`: they are
  case-insensitive, XPath is not. The engine uses `…Matches` instead. It writes them only inside a loose form of a direct
  child path (`//A/B`), as `close` with a warning.
- The engine targets Appium 4. Check which Appium the project runs (`package.json`, the driver version, the cloud
  image). On **Appium 3** (UiAutomator2 server 10.x) run it with `--appium3`: it then does not convert the class patterns that
  need `classNameMatches`, whose `findElements` returns only some of the matches there. If you cannot tell, ask.
- iOS locators, web / WebView XPaths and non-XPath strategies (`id`, `accessibility id`) are out of scope: list
  them as untouched. The engine cannot tell a web XPath from an Android one; if a locator looks like HTML
  (`//div`, `//input[@name=…]`, `@id`, `@href`), say so and leave it.

## STEP 1: Run the deterministic engine

Always run `scripts/convert.js` (Node ≥ 24) before writing any `UiSelector` yourself. It is read-only and prints one
JSON report on stdout.

| Input | Command |
|---|---|
| One or two simple locators | `node <skill-dir>/scripts/convert.js '<xpath>'` |
| A pasted list (anything with quotes or backticks) | write the locators one per line to a temp file, then `node <skill-dir>/scripts/convert.js --file <tmp>` |
| Source files or a folder (page objects, tests) | `node <skill-dir>/scripts/convert.js --scan <file-or-dir>` |

Prefer `--file` over arguments whenever a locator holds a quote or backslash: shell quoting changes locators
silently.

The report has `engine` (where the engine was found), `summary`, `errors` (files not read) and `results[]`. Each result has
`status`, for `exact` and `close` also `locator` (the UiSelector) and `warnings`, for the others `reason` (`code`,
`message`) and often `hint` (a manual rewrite, and how the nearest UiSelector form differs). A pasted locator has `input`
and `findElement` (true: the first element is right, so in a `findElement` call it is exact). With `--scan`: `file`, `line`,
`xpath`, and either `edit` (what the CLI would write) or `blocked` (`code`, `message`: why the file is left alone).

Add `--loose` to a `--scan` only when the user wants the close locators written too: they then have `edit` instead of
`blocked`.

Exit codes: 0 done; 1 wrong arguments; 2 some files could not be read: the report is complete for the rest, name the
files in `errors` to the user; 3 the engine was not found or is older than 3.0: go to **Fallback** below.

## STEP 2: Inspect each result

| Status | What to do |
|---|---|
| `exact` | Use `locator` **exactly as returned**. Do not reformat, reorder or "simplify" it (`textMatches("(?s).*Total.*")` is deliberate, not a long `textContains`). |
| `close` | List it under edge cases with the warning in plain words, and use it when the user accepts the difference: `childSelector` returns at most one match per container with `findElements`; for a direct child `//A/B` it also finds deeper descendants; `classNameMatches` is correct on Appium 4, while on Appium 3 `findElements` loses matches (rerun with `--appium3`); `android.view.View` also matches nodes without a class name; `lower-case()` → `(?i)` differs for `İ`/`ß`; a runtime value with `"` or `\` breaks the locator. |
| `ignored` | `already-converted`: a valid `UiSelector`. `other-platform`, `not-xpath`: out of scope, list as untouched. |
| `unsupported` | Go to STEP 3. |

With `--scan`, look at `blocked.code` too: `needs-loose` is a close locator that `--loose` writes; `no-call` (a constant, a
data file, a JS/TS constant passed to `By.xpath` or joined with more text), `call-not-supported` (Selenium `@FindBy`,
`findElementByXPath`, a string that is only a part of the argument), `client-not-supported` and
`string-not-writable` are left to you: give the `locator` and the strategy change together (see the playbook).

In the audit the engine produced no wrong `UiSelector` on 1170 real XPaths run on an emulator, and its checks
caught 99.5 % of deliberately wrong ones. It converted 77 % of real Android XPath literals (64 % exact); most of the rest have no
`UiSelector` at all (sibling positions, absolute `/hierarchy/…` paths, attributes with
no criterion). `unsupported` means no `UiSelector` exists or none has been proven on a device. Do not override it
with one of your own and present that as a conversion.

## STEP 3: Expert review of unsupported locators

For each locator from STEP 2 that needs review:

1. **Explain why** in one or two sentences, from the engine's `reason` (and its `hint`, when present) and `references/uiselector-rules.md` ("No
   exact UiSelector"). Name the construct (`/` direct child, `following-sibling::`, `[2]` among siblings, `@bounds`,
   …) and the UiSelector / UiAutomator2 limitation behind it.
2. **Recommend a fix** from `references/refactoring-playbook.md`, in this order: a resource id or content
   description in the app, a different single `UiSelector` (only with the page source), two lookups in test code,
   or keeping the XPath. Write sample code in the user's language and framework.
3. **A candidate `UiSelector` is optional.** Write one only if the rules give a form the engine has not been
   checked on (for example `fromParent` for a sibling). Mark it **unverified** and say how to check it: run both
   locators with `findElements` on the screen and compare. Never mark a hand-written `UiSelector` as converted.

Ask for the page source (`driver.getPageSource()`) when a recommendation depends on the screen's structure. Do not
guess the hierarchy.

## Applying the changes

`convert.js` never writes files. When the user asks to apply:

- **Folder or files:** run the main CLI from the engine root printed in the report:
  `node <engine.root>/xpath-to-uiselector.js <dir>` (preview), then add `--write` after the user agrees. It writes the
  exact locators; add `--loose` only when the user wants the close ones written too. Recommend
  a clean git working tree so `git diff` is the undo. The CLI rewrites the strategy call together with the string;
  it leaves every `blocked` locator alone, so edit those by hand.
- **A few locators:** edit them directly with the `locator` from the report, and switch the strategy in the same
  edit. Escape the quotes for the source language (`\"` in Java, Kotlin, C#; none inside single-quoted Python/JS).
- Never apply STEP 3 candidates without the user's explicit agreement.

If the app is Jetpack Compose, add one line: an XPath written for View screens may find nothing on Compose (a `testTag` is a
`resource-id` only with `testTagsAsResourceId`; an `android.widget.Button` node has no text there). The converted
`UiSelector` finds the same elements as the XPath, no more (`references/uiselector-rules.md`, Device facts).

Remind the user once: the conversions are exact for the **default** UiAutomator2 settings; `enforceXPath1`,
`allowInvisibleElements`, `ignoreUnimportantViews`, `enableMultiWindows` or `snapshotMaxDepth` change what XPath sees
(`docs/settings.md` in the engine root).

## Fallback: engine not available

If `convert.js` exits with code 3:

1. Tell the user and offer the options: clone `github.com/domovou69/xpath-to-uiselector` and set
   `XPATH_TO_UISELECTOR_HOME`, or `npm i -g xpath-to-uiselector`. Do not install anything without their agreement.
2. If they want to continue without it, convert using `references/uiselector-rules.md` only. Label every
   `UiSelector` as **rules-only, unverified**. Skip whatever the rules do not cover.

## Report format

Structure the answer exactly like this:

### Converted automatically by script

| # | Original XPath | UiSelector | Note |
|---|---|---|---|

One row per `exact` or `close` result, with `file` and `line` in the note for `--scan`. A warning goes in the note in plain
words. `blocked` rows go here too, noted "not written" with the reason.

### Requires refactoring / Edge-cases

For each locator:

- **Original:** the XPath (and file, if known)
- **Why:** the construct and the limitation
- **Recommendation:** the fix, with test-code sample when useful
- **Candidate UiSelector (unverified):** only if step 3.3 applies

End with the untouched out-of-scope locators (iOS, web, non-XPath) as one short list, and the totals from `summary`.

## Reference files

- `references/uiselector-rules.md`: what converts and how, close forms, what has no exact `UiSelector`, device facts.
- `references/refactoring-playbook.md`: advice per skip reason, with code samples for WebdriverIO, Java and Python.
