# Public Demo Boundary

This repository is a sanitized portfolio and technical-validation project.

## Included

- Application source code, migrations and tests
- OpenSpec requirements, designs and archived change records
- Synthetic evaluation fixtures
- UI screenshots generated from synthetic demo data
- Empty environment-variable template

## Excluded

- `.env` and all API credentials
- Real Xiaohongshu share messages and access parameters
- Source images, OCR payloads and Base64 data
- SQLite databases and personal knowledge cards
- Runtime logs, Playwright reports and dependency directories
- Local Codex configuration

## Claim boundary

Fake providers demonstrate workflow behavior only. They do not establish OCR or
LLM quality. Documents describing real-provider verification contain aggregate
results and safe metadata only; the underlying user-authorized content is not
published.

The collector may fail when a source link expires, requires authentication, is
blocked by the source platform, or cannot pass the configured SSRF policy.
