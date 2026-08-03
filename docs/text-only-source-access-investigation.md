# Text-only Xiaohongshu source-access investigation (2026-08-01)

## Scope

This investigation covers user-initiated, one-link-at-a-time extraction of title and directly available body DOM text for the local personal knowledge-card workflow. It does not authorize bulk crawling, CAPTCHA solving, challenge bypass, account automation, image acquisition or OCR.

## Public platform boundary

- `https://www.xiaohongshu.com/robots.txt` returns `User-agent: *` with `Disallow: /`. Named search crawlers receive only narrow exceptions such as `/explore/` or `/worldcup26`.
- The public Xiaohongshu sharing platform documents share/publish SDK capabilities. No general public API for reading an arbitrary ordinary note body was found in the reviewed official documentation.
- A public web page being visible in an interactive browser does not establish a stable or officially supported server-side extraction interface.

The product must therefore describe live access as best-effort, time-specific compatibility for a local user-authorized workflow. It must not claim general platform support.

## Observed responses

For the user-authorized sample whose query-free identity ends in `6a5a63190000000011019d32`:

- Anonymous Playwright through the configured loopback proxy was redirected to `/website-login/error` and exposed the strong `300012` / IP-risk category. The body contained no post selectors.
- A direct anonymous HTTP request without the share query redirected to an error page carrying `300031` and “当前笔记暂时无法浏览”. The generic application shell still returned a large HTML response, so HTML size alone is not evidence that the note body is available.
- The user's interactive browser could open the shared source. This establishes that browser session/access state can materially change the result, but does not prove that an anonymous or automated browser will receive the same DOM.

## Product decision

1. Keep anonymous ephemeral Playwright as the default and continue to use the complete access-bearing share URL only in memory.
2. Add an explicit optional dedicated local Playwright profile. The operator may complete ordinary login manually in a visible browser. Do not read the user's normal Chrome/Edge profile and do not collect passwords.
3. Store the profile only under an ignored local data directory. Never persist cookies, HTML, query parameters or access tokens in SQLite, logs, fixtures or API responses.
4. Do not solve CAPTCHA, spoof browser fingerprints, retry automatically through challenges or crawl multiple sources automatically.
5. Treat `300012`, `300031`, challenge redirects, login-only and unavailable pages as precise `page_inaccessible` outcomes before either LLM.
6. When a valid post-specific body is already present, remove unrelated login chrome before applying weak login/verification phrases so page-shell text cannot hide directly available body text.
7. Continue aborting image/media requests and keep OCR calls at zero.

## Verification reporting

Deterministic fixtures validate parsing, classification and routing contracts only. Real-page audits must separately report:

- anonymous or dedicated-session mode;
- query-free source identity;
- final access category;
- whether post-specific DOM candidates existed;
- cleaned body character count;
- blocked image/media count;
- classifier/generator call counts; and
- OCR call count (required to remain zero).

One successful source or one successful time window must not be represented as stable Xiaohongshu support.
