# Alibaba Cloud Qwen OCR API Spike

Date: 2026-07-28
OpenSpec task: 8.2
Status: **PASS for real API invocation and MVP model selection**

This report records real Alibaba Cloud Model Studio/DashScope calls on images
acquired from the user-authorized Xiaohongshu post used by task 8.1. It does not
represent fixture or mock behavior as live OCR capability. The share token,
provider credential, source image URLs and Base64 payloads are not stored in the
repository.

## Method and data boundary

- Safe acquisition used the allowlist-constrained Playwright sidecar over the
  operator-configured loopback proxy from task 8.1.
- The page and image destination allowlists remained active, and
  `198.18.0.0/15` was not accepted as a safe application destination.
- Verified WebP response bytes were hashed locally and sent to the provider as
  `data:image/webp;base64,...`; the provider was not asked to fetch a
  Xiaohongshu CDN URL.
- Calls used the DashScope `advanced_recognition` task with `min_pixels=3072`,
  `max_pixels=8388608` and rotation disabled.
- The API region was China North 2 (Beijing), using the still-supported legacy
  endpoint host `dashscope.aliyuncs.com`. The official documentation recommends
  moving to a workspace-specific Beijing endpoint for production.
- Authorized image snapshots used for local inspection are kept under the
  Git-ignored `data/ocr-spike/authorized-images` directory.

Official API and pricing references:

- <https://help.aliyun.com/zh/model-studio/qwen-vl-ocr-api-reference>
- <https://help.aliyun.com/zh/model-studio/qwen-vl-ocr>
- <https://help.aliyun.com/zh/model-studio/qwen3-5-ocr>
- <https://help.aliyun.com/zh/model-studio/qwenvl-ocr>

## Acquisition observations

The real run fetched the page with HTTP 200 and captured four bounded WebP
responses:

| Observed image | Bytes | SHA-256 |
|---|---:|---|
| 1 | 66,566 | `48326cee3e1425b29563de3bf50c46fd7e11805ef6a4bc1a3abf7e223ef3411a` |
| 2 | 187,794 | `b3be831ebc84f0c8632d86e4e1e01c4332df0a90d958580314a1fb8608e6cad5` |
| 3 | 216,116 | `bb440671b0d65d6c20afe34e9896e8ffdba504ac8e5f487a5e62c84f0f06f288` |
| 4 | 177,636 | `f248ef7c13372fab9302025821ad93d2c07266778036832f7ae61a7cd52ca5fd` |

The first two hashes are visually the same first slide with different cropping
or encoding. A second acquisition returned the four resources in a different
network order. Therefore byte-hash deduplication is necessary but insufficient,
and network response order cannot be used as carousel order. Task 8.5 must
derive declared order from post state or DOM and task 8.7 must handle
cross-rendition text duplication.

## Real API measurements

All eight calls returned HTTP 200 and the exact requested model name in the
response `model` field. `qwen3.5-ocr` did not return a dated snapshot identifier,
so the alias cannot be described as a pinned model version.

| Model | Calls | Success | Input tokens | Output tokens | Mean latency | Estimated cost |
|---|---:|---:|---:|---:|---:|---:|
| `qwen3.5-ocr` | 4 | 4 | 10,212 | 5,049 | 8,095 ms | CNY 0.015204 |
| `qwen-vl-ocr-2025-11-20` | 4 | 4 | 10,204 | 4,938 | 9,047 ms | CNY 0.005530 |

Cost is calculated from API-reported tokens and the documented Beijing list
prices current on the run date:

- `qwen3.5-ocr`: CNY 0.5 / million input tokens and CNY 2 / million output
  tokens.
- `qwen-vl-ocr-2025-11-20`: CNY 0.3 / million input tokens and CNY 0.5 /
  million output tokens.

The estimated fixed-snapshot cost was approximately 36% of the `qwen3.5-ocr`
cost for this run. It was approximately 12% slower by mean latency.

## Recognition and localization observations

Both models returned JSON-formatted line records containing `text` and
`rotate_rect`. Central, unobscured Chinese interview-question text was largely
consistent between the models and visibly aligned with the source lines.

Observed quality boundaries:

- both models recognized the main title, four capability dimensions and most
  interview questions;
- `qwen3.5-ocr` retained more of one faint/partially covered line at a slide
  boundary;
- the fixed snapshot correctly read `自研 AI 产品` where `qwen3.5-ocr` returned
  `自营 AI 产品`;
- both models produced incorrect text in faded areas covered by the screenshot
  toolbar near a slide boundary;
- the models occasionally split one source line into multiple OCR regions or
  omitted short text near an occluded boundary;
- every successful response provided localizable `rotate_rect` values, but
  neither response supplied a documented region-level confidence score.

These observations come from implementation-time image inspection, not a
completed authoritative human-labeled CER or localization-IoU study. Task 8.15
must add human labels before accuracy is claimed. For the MVP, faded, occluded
or geometrically invalid regions require explicit human verification and may
not be promoted automatically.

## Failure classification

| Stage | Result | Classification |
|---|---|---|
| Page access | HTTP 200 | `success` |
| Image acquisition | Four bounded WebP resources | `success_with_duplicate_rendition` |
| Base64 Data URL submission | Accepted by both models | `success` |
| Provider authentication | Accepted | `success` |
| Model availability | Both requested models returned | `success` |
| Response schema | Line text plus `rotate_rect` returned | `success` |
| Region confidence | Not documented or returned | `confidence_unavailable` |
| Obscured boundary text | Visible errors in both models | `low_quality_region` |
| Rate limiting / provider outage | Not observed | `not_observed` |

## MVP selection

Select and pin **`qwen-vl-ocr-2025-11-20`** for the MVP.

Reasons:

1. It is an exact dated snapshot; `qwen3.5-ocr` is an alias and the response did
   not expose a dated underlying version.
2. Core unobscured Chinese text and localization were comparable in this small
   run.
3. Its measured cost was materially lower.
4. Its higher latency is acceptable for an asynchronous single-item import
   workflow.

This selection does not mean the fixed snapshot is accurate without review.
`confidence` must remain `null`, `confidence_source` must be `unavailable`, and
`human_verified` must start as `false`. Low-quality or obscured OCR regions must
fail or remain unconfirmed rather than being guessed.
