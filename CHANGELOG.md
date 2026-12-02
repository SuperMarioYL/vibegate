# Changelog

All notable changes to VibeGate are documented here. The format is loosely
based on [Keep a Changelog](https://keepachangelog.com/), and this project
adheres to [Semantic Versioning](https://semver.org/).

## [0.11.0] - 2026-12-03

Fix-led hardening of the shipped checks, found by re-reading the v0.10.0 source
and reproducing each defect against it: the invocation path, the readiness
license predicate, the clean-env start path and the copyleft taxonomy could
each produce a wrong verdict, plus one no-behavior-change cleanup so the report
and the clean-env run cannot disagree about a project's runtime.

### Fixed

- **`fix-file-path-treated-as-project`** — `emit` (src/cli.ts:110) guarded only
  with `existsSync`, so any existing path — including a regular file — was
  scanned as a project. `vibegate <dir>/app.js` reported "no README", "no
  lockfile", "no .gitignore" and exited `2` (RED) for something that is not a
  project, and the report writer then fell back to
  `~/vibegate-report.json`. A path that is missing or not a directory is now the
  documented operational error (exit `1`) with a clear message; no verdict or
  report is produced.
- **`fix-readiness-legacy-licenses-declaration`** — readiness tested only
  `'license' in pkg` (src/scan/readiness.ts:234), so a manifest declaring npm's
  legacy `licenses` array — a form the license scan has understood since v0.8.0
  (`normalizeLicense`) — was told "package.json has no license field declared"
  (a false YELLOW). Both checks now share `normalizeLicense` as the single
  definition of "declared"; an empty `license: ""` is no longer counted as a
  declaration.
- **`fix-sandbox-prestart-lifecycle-bypass`** — the direct-node fast path
  (src/run/sandbox.ts:106) bypassed npm's documented lifecycle while the
  sandbox copy excludes build output, so
  `{prestart:"node build.js", start:"node dist/app.js"}` reported a "Cannot
  find module dist/…" crash even though `npm start` in the same directory exits
  0. A declared `prestart` hook now routes the run through `npm start`; plain
  single-node scripts keep the direct fast path and its timeout-kill behavior.
- **`fix-spdx-or-expression-false-red`** — `isCopyleft` matched substrings, so
  an SPDX disjunction collapsed to its most restrictive branch:
  `(MIT OR GPL-3.0-or-later)` (jszip's real npm license) was flagged strong
  copyleft and turned a healthy app RED. `OR` now takes the least restrictive
  alternative and `AND` the most restrictive; the prose version range
  `GPL v2 or later` stays strong. Documented in `docs/verdict-rubric.md` §6.

### Quality

- **`quality-single-runtime-detection`** — the mini-program marker list existed
  twice (`report/verdict.ts` and `run/sandbox.ts`) and had already drifted once
  over `game.json`. Detection now lives once in `config.ts`; the report and the
  sandbox read the same function, so they cannot disagree about which checks
  ran.

## [0.10.0] - 2026-10-26

Fix-led hardening of the v0.9.0 gate contract: the invocation path can no
longer report success without checking anything, the docs no longer contradict
the exit-code contract, releases always carry downloadable assets, and the
lockstep guard covers the version a user actually reads.

### Fixed

- **`fix-bare-invocation-exit-zero`** — `vibegate` with no usable path printed
  help to stdout and exited `0`. Because `0` is the documented "GREEN/YELLOW
  verdict" code, `vibegate "$UNSET_VAR"` in CI passed while gating nothing. It
  now writes usage to stderr and exits `1` (the contract's operational-error
  code for a missing path).
- **`fix-docs-stale-exit-contract`** — both READMEs and `web/site.json`
  (published on the live site) still claimed "red/yellow findings do not set a
  failing CLI exit", contradicting the v0.9.0 contract documented in the same
  README. The copy now states the shipped behavior: RED exits `2`, YELLOW
  exits `0`.
- **`fix-release-assets-never-attached`** — `.github/workflows/release.yml`
  staged `dist/` but only called `actions/upload-artifact` (expiring Actions
  storage, not linked from the release page) and never `gh release upload`, so
  tags published from a clean tree shipped `0` assets (`v0.9.0` and `v0.7.0`
  have none; `v0.6.0`/`v0.8.0` carried 21). The build job now declares
  `contents: write` and attaches `dist/*` to the release.

### Quality

- **`quality-version-lockstep-cli-surface`** — `tests/version-lockstep.test.ts`
  now also drives the real CLI and asserts its `--version` output equals
  `VERSION`, pinning the `readVersion` fallback that previously could report a
  stale `0.1.0` while every file surface read the new version.

## [0.9.0] - 2026-09-18

The gate can actually gate: a RED verdict now exits non-zero, the spinner no
longer sprays ANSI frames into piped/CI stderr, and version surfaces are
lockstep-pinned.

### Added

- **`feature-exit-code-contract`** — a RED verdict (any fail-severity finding)
  now exits `2`; `0` = green/yellow, `1` = operational error (unchanged).
  v0.8.0 exited `0` on RED (reproduced on `examples/sloppy-mini-program`), so
  a CI step using vibegate passed on exactly the projects the tool said not to
  ship. The contract is documented in both READMEs and covered by
  `tests/exitcode.test.ts`, which drives the real CLI via subprocess.

### Fixed

- **`fix-spinner-non-tty-noise`** — the progress spinner only animates when
  stderr is a TTY. Piped/CI stderr previously collected ~12 escape-coded
  partial lines per second for the whole run.

### Quality

- **`quality-version-lockstep-test`** — `tests/version-lockstep.test.ts` pins
  `VERSION`, `package.json` and `web/site.json` to the same version so no
  future bump can land half-done.

## [0.8.0] - 2026-09-02

### Fixed

- **`fix-license-singular-object-format`** — `normalizeLicense`
  (`src/scan/license.ts`) handles the string form and, since v0.7.0, the legacy
  `licenses` (plural) array-of-objects form. But the legacy npm `license`
  (singular) single-object form — `{"type":"GPL-3.0","url":"..."}` — is a plain
  object that is truthy, not a string, and not an array, so it fell through to
  `return undefined`. `isCopyleft(undefined)` returns `null`, and
  `scanNodeModulesDirect` emitted NO copyleft finding — the same class of
  false-GREEN that v0.7.0 fixed for the array form. A GPL-tainted dependency
  with the deprecated singular-object `license` field sailed through as
  GREEN/YELLOW and the user shipped a GPL-tainted app believing the license was
  clean. `normalizeLicense` now handles a plain object (not array) by
  extracting its `type`/`license`/`name` string — the same extraction logic
  already used for each array element in the v0.7.0 fix — so
  `{"type":"GPL-3.0"}` resolves to `"GPL-3.0"` and `isCopyleft` returns
  `"strong"`.

### Tests

- Added regression coverage in `tests/scan.test.ts`: a fixture whose
  `license` field is the legacy single-object form `{type:"GPL-3.0"}`
  produces a `copyleft-dep-strong` fail finding and `check.status === 'fail'`
  (not a false GREEN).

## [0.7.0] - 2026-08-24

### Fixed

- **`copyleft-missed-legacy-licenses-format`** — `normalizeLicense`
  (`src/scan/license.ts`) only handled string and `Array<string>`. For the
  legacy npm `licenses` field — an array of objects like
  `[{type:"GPL-3.0-only",url:"..."}]` — every object was filtered out and
  `isCopyleft("")` returned `null`, so a strong-copyleft devDependency sailed
  through as a false GREEN. `normalizeLicense` now maps the legacy array-of-
  objects by extracting each entry's `.type`/`.license`/`.name` string so
  `[{type:"GPL-3.0-only"}]` resolves to `"GPL-3.0-only"` and `isCopyleft`
  returns `"strong"`.

## [v0.6.0] - 2026-08-20

### Fixed

- **`fix-clean-env-inherits-parent-env`** — the clean-env sandbox child
  (`src/run/sandbox.ts`) was spawned with `env: { ...process.env, ... }`, so
  the "clean env" actually inherited the dev's whole shell environment. The
  product's marketed core catch is an app that crashes on a missing env var
  (e.g. `MY_CONFIG_TOKEN env var is required` → RED), but a dev who runs the
  app has that token set in their shell; the sandbox child saw it, the app
  exited 0, and runSandbox emitted an `info` pass — a false GREEN on exactly
  the regression the clean-env run exists to catch. Inheriting `process.env`
  also let a sloppy app exfiltrate the dev's real keys into the captured
  stderr. The child now gets a minimal OS/runtime allowlist (PATH, HOME /
  USERPROFILE, and the Windows spawn essentials SYSTEMROOT / PATHEXT / APPDATA
  / LOCALAPPDATA / COMSPEC) plus the CI / color flags — never the app's own
  config tokens — so a missing-config crash surfaces as a real RED, exactly
  as a fresh deploy would.
- **`fix-sandbox-copy-fail-leak-misreport`** — in `runInSandbox` the
  `copyProject` step's catch returned `emptyResult` WITHOUT calling
  `cleanup(sandboxDir)` — the only branch that skipped cleanup — so a
  `vibegate-*` temp dir leaked in `os.tmpdir()` per failed-copy run (an
  unreadable `.cache`/`venv` subdir, a symlink loop, or a special file makes
  `cp` throw after `mkdir` has already created the sandbox dir). And because
  `emptyResult` carried no distinguishing flag, `runSandbox` fell through to
  the generic `code:'crash'` "start crashed in the clean env (exit null)"
  branch — the user was told the start script crashed when in fact the sandbox
  COPY failed and the start script never ran (wrong layer). The catch now
  reclaims the temp dir via `cleanup(sandboxDir)` and stamps a `copyFailed`
  flag; `runSandbox` has a dedicated copy-phase branch (`code:
  'sandbox-copy-failed'`) ahead of the generic crash branch, so the temp dir
  is reclaimed and the verdict names the right layer.
- **`fix-sandbox-stderr-secret-leak`** — the clean-run crash / install /
  timeout findings put `res.stderrTail` VERBATIM into `finding.evidence`, with
  no masking (unlike `scanSecrets`, which masks its evidence). `writeReport`
  then JSON.stringified it raw into `vibegate-report.json`, so a sloppy app
  that embeds a runtime/hardcoded secret in a thrown error (e.g. `throw new
  Error('...=' + secret)`) leaked it UNMASKED into a committed/shareable file.
  The stderr tails are now masked with `maskSecrets` (the exact transform
  `scanSecrets` uses, extracted to `config.ts` as the single source of truth)
  before entering `finding.evidence`, so both the readiness and clean-run
  lanes share one redaction contract.

### Tests

- Added regression coverage in `tests/run.test.ts`: the clean-env child does
  NOT inherit the parent shell env (a missing-`MY_CONFIG_TOKEN` crash surfaces
  as RED even when the dev has the token set in the parent); a copy failure
  reclaims the temp sandbox dir (no `vibegate-*` leak) and is reported as a
  copy-phase failure (not a start crash); a secret embedded in a thrown error
  is masked out of `finding.evidence`. The existing compound-start-script test
  was rewritten to bake marker paths into the scripts (the clean-env child no
  longer inherits parent env vars).

## [v0.5.0] - 2026-08-17

### Fixed

- **`fix-start-script-shell-metacharacters`** — the clean-env sandbox's
  node-runtime start-command runner (`src/run/sandbox.ts`) took the direct-`node`
  fast path whenever the start script began with `node `, then `.split(/\s+/)`d
  the remainder into argv and ran it WITHOUT a shell. So compound start scripts
  (`node seed.js && node server.js`) had `&&`/`||`/`;`/pipes/quotes become
  LITERAL argv to the first node script — `server.js` never ran, so a crash
  there was never observed (a false GREEN), or `seed.js` choked on the
  unexpected argv (a false RED). The sandbox thus executed a different command
  than `npm start` would. The runner now detects shell metacharacters
  (`&&`, `||`, `;`, `|`, `&`, `<`, `>`, `$`, backtick, quotes, `()`, `\`) and
  falls back to `npm start` (npm runs scripts through a shell) for compound
  scripts, while keeping the direct-`node` fast path (and its SIGTERM-reaches-
  the-real-process optimization) for metacharacter-free single-node scripts.
- **`fix-dead-fix-hints-remediation`** — the bilingual `FIX_HINTS` catalog
  (`src/report/i18n.ts`) — 14 "how to fix" strings keyed by codes like
  `no-readme`, `crash`, `install-failed` — was exported but NEVER consulted.
  The "Top fixes (how to fix)" / "首要修复建议（怎么修）" report section just
  re-listed the `✗` fail messages (already shown in the body) via
  `lang.finding(f)`, so a non-dev learned WHAT was broken but not HOW to fix it.
  Each `Finding` now carries a stable `code` stamped at emission time in
  readiness/license/sandbox (added to the `Finding` type + AJV schema), and
  `block()` looks up `FIX_HINTS[f.code][lang]` for the top-3 list (falling back
  to the fail message when no hint exists for that code), so the section emits
  the prepared bilingual how-to-fix instructions.

### Tests

- Added regression coverage in `tests/run.test.ts`: `startCommand` unit tests
  assert a plain `node app.js` keeps the direct-node fast path while compound /
  shell-y scripts (`&&`, `||`, `|`, `;`, quotes, `$`, backticks, redirects)
  fall back to `npm start`; a process-level test asserts a compound
  `node seed.js && node server.js` start script runs BOTH scripts through npm's
  shell so the crash in `server.js` is observed (no false GREEN).
- Added regression coverage in `tests/scan.test.ts`: a `no-readme` finding
  renders its `FIX_HINTS` bilingual hint (not the fail message) in the top-fixes
  section, plus an end-to-end test that the sloppy fixture stamps the `no-readme`
  code and renders the hint.

## [v0.4.0] - 2026-08-13

### Fixed

- **`fix-lgpl-misclassified-strong-copyleft`** — `isCopyleft` (`src/config.ts`)
  checked `COPYLEFT_STRONG` before `COPYLEFT_WEAK` using substring matching, and
  the bare `'gpl'` entry is a substring of `'lgpl'`, so every LGPL license
  matched STRONG first and returned `'strong'`. A project with an LGPL-licensed
  dependency therefore got a `severity:fail` "strong copyleft" finding — a
  false RED on the canonical happy path — when LGPL only requires attribution +
  license text (a warn). The WEAK list is now checked before STRONG (safe —
  AGPL/SSPL/GFDL/GPL ids match no weak pattern and still fall through to
  strong). `isCopyleft('LGPL-3.0')` now returns `'weak'`.
- **`fix-aws-40char-secret-false-positive`** — the bare 40-char AWS-secret
  pattern (`src/config.ts`) matched any standalone 40-char run of base64-ish
  chars; hex is a subset, so 40-hex git commit SHAs / sha1 hashes in source or
  comments were flagged `severity:fail` "hardcoded secret", turning the verdict
  RED on a healthy project that merely referenced a commit SHA. The pattern now
  excludes pure-40-hex runs (incl. uppercase-hex SHAs and 64-char sha256 runs)
  via a negative lookahead, while still detecting real AWS secrets (40-char
  mixed base64 that always contains a non-hex char). A 40-hex git SHA is no
  longer flagged as a secret.

### Tests

- Added `tests/config.test.ts` (run via `npm test`) with regression coverage
  for both fixes: LGPL-3.0 / LGPL-2.1 → weak and GPL-3.0 / AGPL-3.0 → strong;
  a 40-hex git SHA is not flagged while a real-ish AWS secret (mixed base64)
  still is.

## [v0.3.0] - 2026-08-10

### Fixed

- `fix-nodemodules-committed-false-positive` — distinguish `node_modules`
  present (gitignored) from genuinely tracked; the hard "committed" FAIL only
  fires when `node_modules` is tracked by git, otherwise a warn ("present —
  verify gitignored").
- `fix-secret-regex-case-sensitive` — the generic credential-assignment
  pattern is now compiled case-insensitively so uppercase / mixed-case keys
  (`API_KEY`, `PASSWORD`, `dbPassword`, `TOKEN`) are detected.
- `fix-console-log-in-tests-false-positive` — `SCAN_IGNORE` now excludes
  test / spec / example / `*.d.ts` globs so legitimate `console.log` in
  non-production files is no longer flagged as "left in a production path".

## [v0.2.0] - 2026-08-05

### Fixed

- `fix-sandbox-runtime-game-json` — `detectRuntimeForRun` now checks
  `game.json`, so a game.json-only WeChat mini-game is treated as a
  mini-program (sandbox skipped) consistently with the verdict's runtime
  classification.
- `fix-install-timeout-misreported` — an `npm install` timeout is reported as
  "dependency install timed out" rather than the generic "start timed out".

### Added

- Bilingual product landing site (`web/site.json`) published via GitHub Pages.

## [v0.1.0] - 2026-07-28

### Added

- `vibegate ./my-app` — one-command bilingual (zh + en) traffic-light verdict
  combining a clean-env sandbox run, production-readiness heuristics, and a
  license / copyright scan. Ships `vibegate@0.1.0` to npm.
