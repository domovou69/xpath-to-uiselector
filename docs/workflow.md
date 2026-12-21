# Workflow

How the project is kept correct when Appium changes: six steps, two loops. The converter itself is in
[how-it-works.md](how-it-works.md); the terms (S, R, C, DRIFT, VACUOUS) are listed at the end of that file.

```mermaid
flowchart LR
  W["1 Watch<br/>CI, quarterly"] --> A["2 Analyse<br/>Claude"]
  A --> C["3 Check<br/>emulator"]
  C --> R["4 Review<br/>fresh context"]
  R --> P["5 PR + merge<br/>maintainer"]
  P --> REL["6 Release<br/>npm"]
  C -- "fix loop" --> C
  R -. "backlog" .-> KI[("known-issues.md")]
  KI -. "fix on touch" .-> C
```

| Step | Who | Output |
| --- | --- | --- |
| 1 Watch | CI, no LLM | an issue with the changed upstream files, or nothing |
| 2 Analyse | Claude, maintainer decides | which rules may have changed; new conversions to implement or defer |
| 3 Check | Claude on the emulator | verdicts per case; a fix, a new case and a new trap screen element when one is wrong |
| 4 Review | Claude in a fresh context | P1 fixed now; the rest in the backlog |
| 5 PR + merge | maintainer | merged PR, closed issue |
| 6 Release | maintainer publishes | npm version, tag, GitHub release |

## 1. Watch

```mermaid
flowchart LR
  T["Cron (7th of Jan/Apr/Jul/Oct)<br/>or manual run"] --> W{"Newest Sauce Labs image<br/>vs checked in upstream.json"}
  W -->|same| S["Job summary only"]
  W -->|changed| I["Issue 'upstream' + email"]
  W -->|failed| F["Failed job + email,<br/>rerun when the image is listed"]
```

- The target is the newest Sauce Labs real-device image, never npm `latest`: the driver and server versions are what
  that image pins. Today: Appium 4.0.1, driver 10.1.0, server 11.5.0.
- It also watches upstream issues listed in `audit/upstream.json` (for example the UiSelector deprecation,
  driver#812). A moved issue needs no device run: read it, update `seen`, plan a new target if Appium added one.
- Details: [audit/upstream/README.md](../audit/upstream/README.md).

## 2. Analyse

```mermaid
flowchart LR
  I["Issue"] --> R["Read changed files<br/>against reference/ rows"]
  R --> N["New conversions?<br/>maintainer: implement or defer"]
  N --> D{"A rule may have changed?"}
  D -->|no| U["Update versions"]
  D -->|yes| C["Go to 3 Check"]
```

- **New conversions come first**, before any PR. List what the release makes possible that the converter skips today.
  Each one is implemented or recorded under "Possible new conversions" in [known-issues.md](known-issues.md), never
  dropped silently. A device run also prints a skip case whose probe now agrees with the XPath and fails until it is
  decided; a skip case without a probe is found only by reading the changed files.
- Updating versions means, in this order: `checked` in `audit/upstream.json`, then
  [environment.md](environment.md), [results.md](results.md), "Checked with" in the README and the devDependencies.

## 3. Check

```mermaid
flowchart LR
  G["Estimate + maintainer's yes<br/>network and power asked"] --> T["Unit tests, spec:check,<br/>offline corpus"]
  T --> D["Emulator: S cases, K cases (Compose),<br/>then R fuzz"]
  D --> V{"Unexpected verdict<br/>or new capability?"}
  V -->|no| OK["Pass"]
  V -->|yes| F["Fix converter + case + trap"] --> T
```

- Cheap checks first; the emulator only when a rule may have changed. This repository's Appium runs on port 4724.
- Only an **unexpected** verdict is a finding. A close case that differs from its XPath (DIFFERS) is the documented
  reason it is close.
- What each check proves is in the table below.

## 4. Review

```mermaid
flowchart LR
  R["One review round<br/>(/code-review, fresh context)"] -->|P1| F["Fix now"] --> P["PR"]
  R -->|P2, P3| K[("known-issues.md")]
  R -->|clean| P
```

- Fixed now only what gives a silently wrong result or a crash on input a real user could have. Everything else goes to
  [known-issues.md](known-issues.md) with a priority, whether the corpus hits it, and when to fix it.
- The fixes of a review are reviewed again only when one of them is P1.
- A backlog item is fixed together with the next change that edits the same code (fix on touch).

## 5. PR and merge

One branch and one PR per change, from a fresh `main`. CI runs the unit tests (Node 20, 22, 24, 26), `spec:check` and the
playground parity check. The maintainer reviews and merges, then closes the upstream issue. A change to `lib/`
redeploys the playground.

## 6. Release

Only when what the converter writes changed. A version PR with the changelog, then the maintainer checks the version,
runs `npm publish`, and Claude checks it with `npx` in a clean folder, tags it and creates the GitHub release. The
README is the npm page, so a README change reaches npm only with the next release.

## What each check proves

| Check | Where | Runs | What it proves |
| --- | --- | --- | --- |
| `npm test` | CI | every PR | how a literal is read and written back in each language, the scanner, `--write` |
| `npm run spec:check` | CI | every PR | every rule row in `reference/` is cited by at least one S case |
| Playground parity | CI | every PR | the online converter gives the library's output |
| S cases (about 170) | emulator | after a stack or converter change | XPath and UiSelector return the same elements in the same order on six trap screens |
| K cases (16) and 5 real-world forms (Compose) | emulator | the same run (`npm run oracle:compose`, about 2 minutes) | XPath and UiSelector return the same elements on the Jetpack Compose screen; the S cases cannot show it, they are written for View screens |
| Skip probes | emulator | the same run | a skipped form that now agrees with the XPath is reported as a new capability |
| R fuzz (1170 real XPaths) | emulator | the same run | each real-world form on screens built from itself: targets, near misses, position n+1 |
| Mutants (19 kinds on the R fuzz screens, 30 kinds for the S cases) | emulator | the same run (`run.js --mutants --resume`, about 2 minutes) | the screens can tell a wrong conversion from a right one: a matching count alone is not proof. S cases: 457 of 460 scored mutants killed, 46 equivalent; `npm run spec:check` fails on a mutant with no run on the current screens and on a survivor with no recorded decision |
| Offline corpus | local | after a converter change | how many of the 1884 real literals convert, by form |

The six S screens (`audit/device/screens.js`): `attrs` (near misses: case, `""` against null, the Kelvin sign,
a range widget), `tree` (duplicates at several depths, nested matches), `deep` (a 100-level chain across the
70-level source limit), `windows` (a popup window and a toast), `nest` (several containers, matches before, between and
after them), `traps` (near misses that kill the S mutants no other screen tells apart). Every case runs on every screen, so each screen is also a trap for the others.

## What gets converted

| Group | Examples | Outcome |
| --- | --- | --- |
| Attributes and class steps | `//A[@text="x"]`, `@resource-id`, `@content-desc`, `@class` | exact |
| Booleans, `[@text]`, `[@index]` | `[@enabled="true"]`, existence tests | exact (some are dropped as always true) |
| Functions | `contains`, `starts-with`, `ends-with`, `matches`, `translate`, `lower-case` | exact as `*Matches` |
| Positions | `(//A)[n]`, `(//A//B)[1]` | exact; deeper positions are skipped |
| Descendant paths | `//A//B` | close (`childSelector`: the first element agrees, so exact in `findElement`) |
| Direct child | `//A/B` | close (`childSelector`, a loose form: also finds deeper elements) |
| Class patterns, unions, `self::` | `contains(@class,"Button")`, `//A \| //B` | close on Appium 4 (`classNameMatches`), exact in `findElement`; unsupported with `--appium3` |
| Runtime values | `${x}`, `%s`, f-strings | close, with a warning |
| Not expressible | axes, siblings, `bounds`, `hint`, web XPaths | unsupported, with the reason and a hint |

The full list is in [reference.md](reference.md). A form moves from skipped to converted in one way only: its probe
on the emulator agrees with the XPath, the maintainer decides to implement it, and its S case changes from `skip` to
`exact` or `close`.

## Where the rules live

| Rule | Place |
| --- | --- |
| Personal working rules (cost estimate, branch and PR, fix scope, language) | the maintainer's global `CLAUDE.md` |
| How to build and audit a converter, run the emulator, release to npm | claude-kit skills |
| Stages and checklists | [PLAN.md](../PLAN.md) |
| Facts every rule cites (server, UiSelector, XPath) | [reference/](../reference/README.md) |
| Checked versions, watched files, tracked issues | [audit/upstream.json](../audit/upstream.json) |
| Skip cases whose probe agrees with the XPath, and the decision | [audit/new-capabilities.json](../audit/new-capabilities.json) |
| Known bugs, deliberate omissions and why | [known-issues.md](known-issues.md) |
| Changes for users | [CHANGELOG.md](../CHANGELOG.md) |
| Rules for people converting their own tests with the tool | [.claude/skills/xpath-to-uiselector/](../.claude/skills/xpath-to-uiselector/SKILL.md) |

A skill is enough for the work itself. A separate agent pays off in one place: the review, which needs a fresh
context because the author misses their own mistakes. A rule that can be a script (a trap for every case, the same
version in every document) should become one.
