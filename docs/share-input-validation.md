# Complete Xiaohongshu Share-input Validation

Date: 2026-07-28
Change: `support-xiaohongshu-share-text-input`

## Result

A user-authorized ordinary Xiaohongshu share message containing a sequence
number, title, emoji, share code and access-bearing URL completed the real
application workflow without manual URL editing:

`complete share text -> deterministic URL extraction -> target post access ->
ordered images -> Qwen OCR -> mixed evidence -> DeepSeek draft -> persistence`

The run reached `awaiting_review` with:

- 5/5 ordered post images processed;
- 74 localized OCR evidence regions;
- 6 draft knowledge points;
- every draft point deterministically bound to stored evidence;
- Qwen model/version `qwen-vl-ocr-2025-11-20`;
- DeepSeek model `deepseek-v4-flash`.

## Privacy verification

The validation report recorded only boolean leak checks and safe source
metadata. It did not print the submitted share message, share code, query
string or access token.

- Raw share input persisted: false.
- Access-parameter names persisted: false.
- Workflow source URL contains a query: false.
- Card source or canonical URL contains a query: false.
- Secret or Base64 payload logging: false.

The persisted canonical source is the query-free target-post path. The complete
access-bearing URL existed only in the active acquisition workflow.

## Remaining boundaries

- A valid or currently authorized share link is still required to pass
  Xiaohongshu access controls.
- Multiple distinct supported links are rejected rather than resolved
  heuristically.
- Share-text parsing does not expand the supported-source allowlist or weaken
  redirect, target-post identity or SSRF checks.
- OCR confidence remains unavailable unless documented by the provider, and
  image evidence still requires human review before confirmation.
