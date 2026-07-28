# OCR-backed MVP Verification Status

Date: 2026-07-28
Change: `build-evidence-grounded-knowledge-assets`

## Current result

The ordinary-share-link MVP completed a real provider-backed application run
and reached `awaiting_review`. No fixture, mock OCR provider or fake knowledge
generator was used in this run.

The validated path was:

`authorized share link -> matching post page -> ordered carousel images ->
Qwen OCR -> mixed evidence -> DeepSeek draft -> deterministic grounding ->
draft persistence`

The application first rejected a token-free URL that redirected to the generic
`/explore` feed. The acquisition implementation now requires the final page to
contain the same post identifier as the submitted link, selects images only
from the target `.note-slider`, excludes exact Swiper duplicate nodes and then
deduplicates immutable image hashes.

## Measured real application run

- Final canonical post path: `/explore/6a5df0e70000000014006bd7`.
- Ordered source images: 3, with orders 0, 1 and 2.
- OCR provider: Alibaba Cloud Model Studio.
- OCR model/version: `qwen-vl-ocr-2025-11-20`.
- OCR outcomes: 3/3 successful.
- OCR regions: 91.
- OCR confidence: unavailable for all 91 regions and preserved as `null`.
- Human verification: 0/91 before review, preserved as `false`.
- Per-image OCR latency: 8,628 ms, 9,797 ms and 10,035 ms.
- Per-image estimated OCR cost: CNY 0.0013308, 0.0014493 and 0.0014188.
- Knowledge generator: DeepSeek `deepseek-v4-flash`.
- Generation latency: 16,308 ms.
- Draft knowledge points: 5.
- Deterministic grounding: every draft point has at least one verified evidence
  identifier.
- Persisted workflow status: `awaiting_review`.

The run stored only local validation artifacts and did not print API keys,
Base64 image payloads or raw OCR/source text. The local database path is
`data/live-e2e-validation-2026-07-28T10-53-15-705Z.db`.

## Paired-model spike evidence

The earlier provider spike remains the comparison evidence used to select the
pinned model:

| Model | Calls | Input tokens | Output tokens | Mean latency | Estimated cost |
|---|---:|---:|---:|---:|---:|
| `qwen3.5-ocr` | 4 | 10,212 | 5,049 | 8,095 ms | CNY 0.015204 |
| `qwen-vl-ocr-2025-11-20` | 4 | 10,204 | 4,938 | 9,047 ms | CNY 0.005530 |

These are provider measurements, not human-labeled accuracy results. The live
application run separately established the correct three-image carousel order.

## Deterministic verification

- TypeScript type-check: pass.
- ESLint: pass.
- Vitest: 12 files, 41 tests passed.
- Production build: pass.
- Synthetic text evaluation: evidence binding 1.0, Recall@5 1.0 and source
  traceability 1.0 on the explicitly synthetic fixture.
- OCR evaluation runner: pass with status `awaiting-human-region-labels`; all
  human-dependent metrics remain `null`.
- Playwright: 22 tests passed across 375px, 768px and 1440px, including
  responsive overflow checks, serious/critical accessibility checks, OCR
  region rendering, unavailable-confidence display, model provenance,
  human-verification controls and keyboard order.
- OpenSpec strict validation: pass.
- `git diff --check`: pass.

## Remaining support boundaries

- Human region labels are still required before reporting Chinese OCR accuracy,
  localization acceptance or human-verification disagreement metrics.
- The live result is one authorized Xiaohongshu post, not evidence that all
  Xiaohongshu layouts or access states are supported.
- Expired tokens, login/captcha walls, inaccessible images, rate limits,
  malformed responses and low-quality OCR remain explicit failure outcomes.
- General visual understanding, chart reasoning, video and audio are excluded.
- A draft is not a confirmed knowledge asset until the user reviews the title,
  points and point-to-evidence relationships and verifies image evidence.
