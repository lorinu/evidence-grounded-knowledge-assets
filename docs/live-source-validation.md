# Live Xiaohongshu Source Validation

This log records user-authorized, read-only validation of the text extractor. Share tokens and complete query strings are deliberately omitted.

## Share-input privacy boundary

The collection API accepts either a pure Xiaohongshu HTTPS URL or complete
share text. It deterministically extracts one supported URL before acquisition.
The complete URL, including access parameters required to reach the post, is
held only for the active in-memory acquisition workflow. Workflow runs, source
records, API responses, logs and telemetry retain only the query-free source
identity or verified query-free canonical post URL. Raw share text, share
codes, query strings and fragments are not durable inputs.

## Validation status

- OpenSpec task: 2.7
- Overall status: **in progress**
- Required boundary: a small set of user-authorized, text-dominant Xiaohongshu links
- Samples received: 1
- Positive end-to-end extractor samples: 0

One sample is not enough to establish a supported-source success boundary. Fixture-backed tests remain separate from live-source evidence.

## Sample 01 — AI product internship interview post

- Authorization date: 2026-07-28
- Submitted pattern: `https://www.xiaohongshu.com/discovery/item/:id?...`
- Sensitive query values retained in this document: none
- Intended content: AI product internship interview experience

### Product-path result

| Check | Result |
|---|---|
| URL allowlist | PASS |
| DNS/IP safety preflight | BLOCKED |
| HTTP extraction | NOT STARTED |
| Draft created | NO |
| LLM invoked | NO |
| API result | HTTP 422, `unsafe_destination` |

The local DNS/proxy environment resolved `www.xiaohongshu.com` to an address in `198.18.0.0/15`. That range is reserved for benchmarking and is also commonly used as a synthetic TUN/fake-IP range. The SSRF preflight intentionally rejects it. The security rule was not weakened for this test.

### Non-product diagnostic

A separate read-only diagnostic request was used only to distinguish an environment preflight failure from a source-page parsing failure. It bypassed the application's destination preflight, did not persist content and is **not** counted as product-path extraction success.

| Observation | Result |
|---|---|
| HTTP status | 200 |
| Content type | `text/html; charset=utf-8` |
| HTML characters | 733,019 |
| Parsed title | Available |
| Parsed author | Missing |
| Candidate raw text | 719 characters |
| Candidate blocks | 5 |

Two blocks were platform boilerplate. The other three were overlapping nested copies of the same caption; the smallest substantive caption was approximately 202 characters. The text describes the author's internship-search experience, while the detailed interview content appears likely to be carried by images. Because multimodal extraction is outside the MVP, this sample is not a suitable text-dominant positive case.

### Failure modes established by this sample

1. A local fake-IP/TUN DNS configuration can cause the safe fetcher to reject a public allowlisted hostname before HTTP access.
2. Xiaohongshu's rendered HTML can expose nested duplicate caption nodes, which inflate the current raw-text sufficiency count.
3. Author metadata may be absent even when a title and caption are present.
4. A post can expose enough caption text to pass a character threshold while its main reusable knowledge remains image-only.

### Product decision

- Keep the `198.18.0.0/15` SSRF block; do not trade away the safety boundary for local proxy compatibility.
- Do not claim this post as successfully imported by the product.
- Do not infer the interview questions from unavailable images.
- Use this case as a negative/boundary sample when refining duplicate removal and text-dominance checks.

## Currently declared host patterns

- `xiaohongshu.com` and its subdomains, HTTPS only
- `xhslink.com` and its subdomains, HTTPS only
- Every redirect must remain on the allowlist and pass public-destination checks

The direct `/discovery/item/:id` pattern reached valid HTML only in the non-product diagnostic; it is not yet verified end to end through the safe fetcher in this environment.

## Evidence still needed

To complete task 2.7, obtain two to four additional authorized samples:

- at least two posts whose useful knowledge is present in the HTML caption/body rather than only in images;
- preferably both a direct `xiaohongshu.com` URL and an `xhslink.com` share URL;
- one expected boundary case with insufficient visible text.

Record only redacted URL patterns, extraction classifications and aggregate text/block diagnostics.
