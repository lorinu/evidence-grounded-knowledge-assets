# Text-only workflow release candidate

Prepared on 2026-08-03 from branch `codex/integrated-evidence-review` against commit `0195a12`.
This document defines the intended GitHub change boundary; it is not a record of a commit or push.

## User-visible capability

- Adds `/text-cards` for one-link-at-a-time Xiaohongshu DOM text extraction.
- Extracts cleaned title and body text only, then persists classification before generation.
- Routes `interview`, `knowledge`, and `experience` to their versioned typed generators.
- Returns `unsupported` for insufficient/inaccessible text and never falls back to OCR.
- Shows extraction, classification reason/confidence, selected template, and generated result.
- Keeps item-level source correspondence in the backend while interview UI shows only question and assessment focus.

## Release file groups

- Contracts and workflow: `src/domain/text-only-*`, `src/workflows/text-only-card.ts`, and `src/services/text-only-card-service.ts`.
- Acquisition and models: `src/infrastructure/text-only-*` and `src/cli/text-only-browser-session.ts`.
- API and composition: additive changes in `src/api/app.ts`, `src/config.ts`, and `src/index.ts`.
- Web UI: `src/web/text-only-view.ts`, additive web model/client/API/component changes, and `public/styles.css`.
- Persistence: reversible migration `008_text_only_card_runs` and its dedicated repository.
- Verification: text-only unit/API/workflow tests, Playwright coverage, sanitized golden metadata, and the opt-in live-audit command.
- Specification and documentation: the active OpenSpec change plus the source-access and verification notes.

## Explicitly excluded from GitHub

- `.env` and `.env.text-only-session`.
- `data/`, including SQLite databases and dedicated Chromium/Edge profiles containing cookies.
- `dist/`, generated `public/app.js`, test reports, screenshots, logs, coverage, and other artifacts.
- Raw share text, query strings, `xsec_token` values, cookies, passwords, API keys, source HTML, and source-body runtime records.

These paths are covered by `.gitignore`. The release-candidate reverse scan found no real Xiaohongshu
access token, DeepSeek API key, cookie assignment, private key, or user-specific absolute path in the
tracked and prospective untracked files.

## Verification status

- Vitest: 24 files, 119 tests passed.
- Playwright: 33 tests passed at the configured mobile, tablet, and desktop acceptance sizes.
- TypeScript typecheck, ESLint, production build, and `git diff --check`: passed.
- OpenSpec strict validation: 6 passed, 0 failed.
- Deterministic golden classification: 3/3 interview, 3/3 knowledge, 3/3 experience; correct route 9/9.
- Isolation assertions: zero OCR calls and no image/OCR/Evidence Block/review/index writes from the text-only path.

## Truthful remaining boundaries

- OpenSpec task 1.5 remains open until the user separately confirms the exact cleaned nine-fixture snapshots.
- OpenSpec task 8.5 remains open until a fresh opt-in external-page audit reports anonymous and dedicated-session outcomes separately.
- Xiaohongshu access is session- and risk-control-dependent. Fixture correctness and one successful live run do not prove stable future access.
- Generated text-only cards are not automatically confirmed, indexed, or added to the trusted knowledge library.

## Pre-commit rule

Review and stage only the files listed by `git diff --name-only` and
`git ls-files --others --exclude-standard`. Do not use a broad add command until the ignored-path and
credential scans have been rechecked. Commit and push should be a separate, explicitly authorized step.
