# Text-only workflow verification (updated 2026-08-03)

## Implemented boundary

- Independent route and API: `/text-cards`, `POST /api/text-card-runs`, `GET /api/text-card-runs/:id`.
- DOM title/body only. Browser `image` and `media` requests are aborted.
- No automatic OCR fallback, image response collector, image file write, Evidence Block, review task, embedding, or search indexing.
- Classification is persisted before template selection and remains inspectable if generation later fails.
- Outputs are labelled as generated results, not reviewed, confirmed, indexed, or trusted-library assets.

## Deterministic verification

- Sanitized golden classification: 3/3 interview, 3/3 knowledge, 3/3 experience.
- Correct frozen template route: 9/9.
- Vitest: 24 files, 119 tests passed.
- Playwright: 33 tests passed, including 375px, 768px, and 1440px text-only processing, unsupported, failed, interview, knowledge, and experience states.
- Typecheck, lint, production build, `git diff --check`, and `openspec validate --all --strict` passed.
- Access-token reverse scan found no real `xsec_token=AB...` or long access-bearing share token in the implementation, fixtures, or active OpenSpec change.
- Counted/throwing isolation tests observed zero OCR calls; API persistence tests observed zero source-image, OCR run, OCR Region, Evidence Block, review-task, embedding, or index rows.

The 2026-08-03 release-candidate rerun also passed TypeScript typecheck, ESLint, the production build,
33 Playwright tests, `git diff --check`, targeted credential/token reverse scans, and strict validation of
all six OpenSpec items. The reverse scan covered the tracked and prospective untracked release files;
ignored local session, database, build, and test-output directories were not made release candidates.

## Live-source status

The pre-implementation read-only audit reached all nine user-provided sources on the first pass, extracted direct text, and blocked 148 image/media requests in aggregate. A later representative repeat encountered the site's `300012` access challenge, so this is not evidence of stable future access. The implementation does not retry through that challenge and reports it separately as `page_inaccessible`.

`npm run evaluate:text-only-live` is deliberately opt-in. It accepts access-bearing inputs only through the ephemeral `TEXT_ONLY_SOURCE_INPUTS_JSON` environment value and prints query-free identities plus aggregate outcomes. It does not write source HTML, body snapshots, images, cards, or database rows.

### 2026-08-01 dedicated-session generation-contract check

- A user-operated dedicated local Playwright session acquired the query-free source identity ending in `6a5a63190000000011019d32` from its complete access-bearing share input.
- The persisted extraction contained a 439-character cleaned body; DeepSeek classification returned `interview` with confidence `0.95` before generation.
- The original v1 generation prompt returned valid JSON that failed the frozen card Schema. No raw provider response was persisted, so the original missing/extra field could not be reconstructed.
- After adding the complete type-specific v2 JSON contract and routed interview-only Schema, one controlled DeepSeek generation call against the already persisted immutable extraction returned one `interview_question_set` with 11 questions and passed source-fidelity validation.
- The compatibility check did not re-acquire the page, write a result into the prior failed run, invoke OCR or read image/media content. OCR calls were zero.
- This is one time-specific compatibility result, not stable population-level Xiaohongshu access evidence. A fresh browser submission remains required for full source-to-card closure.

Subsequent deterministic hardening uses `interview-question-set-v3`, `knowledge-learning-v3`, and
`experience-learning-v2`. Interview v3 removes workflow questions, headings, overview duplicates and
answer-bearing assessment text. Knowledge v3 lets the model return semantic drafts only; the backend
owns IDs and parent/child relationships before validating the unchanged final card Schema.

## Remaining acceptance input

The nine deterministic fixtures contain sanitized cleaned title/body snapshots derived from the approved sources and labels. The user has not yet separately confirmed the exact cleaned snapshot text, so OpenSpec task 1.5 remains open. This does not change the implemented workflow or the 9/9 label regression result; it records the human-acceptance boundary truthfully.

OpenSpec task 8.5 also remains open because the 2026-08-03 release-candidate verification deliberately
did not reuse local access-bearing inputs or run a fresh external-page audit. A future opt-in audit must
report anonymous and dedicated-session access separately and must not be treated as deterministic CI.
