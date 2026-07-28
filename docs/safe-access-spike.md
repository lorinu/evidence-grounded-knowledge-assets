# Proxy/TUN Safe-access Spike

Date: 2026-07-28
OpenSpec task: 8.1
Status: **PASS for a bounded local transport design; not yet integrated into the product path**

This spike used the user-authorized Xiaohongshu post already recorded in
`docs/live-source-validation.md`. Share tokens and complete query strings are not
stored in this repository.

## Environment evidence

- Windows resolves `www.xiaohongshu.com` to `198.18.0.54`.
- The active route is provided by `Meta Tunnel`.
- WinHTTP is direct, while the current-user explicit HTTP proxy is
  `127.0.0.1:7897`.
- The existing product fetcher correctly returns `unsafe_destination` before an
  HTTP request because `198.18.0.0/15` remains a blocked synthetic/benchmark
  range.

## Mechanisms tested

### Direct product fetch

Result: **BLOCKED as designed**.

The application must not reinterpret `198.18.0.54` as a public destination or
remove `198.18.0.0/15` from its SSRF checks.

### Bounded HTTP fetch over an operator-configured loopback proxy

Script: `scripts/safe-access-spike.mjs`

The script separates destination authorization from transport selection:

1. the remote target must be HTTPS and match the Xiaohongshu page or CDN
   allowlist;
2. the proxy must be an operator-configured, credential-free loopback HTTP(S)
   endpoint;
3. redirects are manual and every redirect target is re-authorized;
4. response type, byte size, timeout and redirect count are bounded;
5. `198.18.0.0/15` is never accepted as a remote destination.

The authorized page returned HTTP 200 and approximately 740 KB of HTML. Static
HTML exposed CDN candidates, but the only post-like `sns-webpic` candidate
returned HTTP 403 when fetched outside a browser session. A large platform PNG
was fetchable, which proves proxy transport but not ordered post-image
acquisition.

### Allowlist-constrained browser sidecar over the loopback proxy

Script: `scripts/browser-access-spike.mjs`

The browser intercepts every request and aborts remote requests outside
`xiaohongshu.com`, `xhslink.com` and `xhscdn.com`. The authorized run produced:

| Check | Result |
|---|---|
| Page | HTTP 200, `text/html`, 739,964 bytes |
| Final page pattern | `www.xiaohongshu.com/discovery/item/:id` |
| Post-image host | `sns-webpic-qc.xhscdn.com` |
| Post-image type | `image/webp` |
| Distinct post-image hashes observed | 3 |
| Distinct post-image byte sizes | 66,566; 187,794; 216,116 |
| Third-party hosts blocked | 1 |
| Share token persisted | No |

The first image response appeared twice with the same SHA-256 hash. This proves
that content hashing is required before assigning durable image order.

## Accepted design for implementation

For this local proxy/TUN profile, use an **operator-configured browser acquisition
sidecar**:

- the application validates the submitted URL before handing it to the sidecar;
- the sidecar accepts only a loopback proxy configured outside user input;
- all navigation, redirect and resource requests are checked against separate
  page and image-host allowlists;
- only successful post-document and image responses with approved MIME types and
  bounded sizes are returned;
- image bytes are hashed and deduplicated before source order is assigned;
- the sidecar returns bytes and provenance, never an unrestricted URL-fetch
  primitive;
- the direct fetch path continues to block fake-IP results.

The product implementation must not accept an arbitrary proxy URL, arbitrary
remote host, browser cookie bundle or user-controlled request headers.

## Rejected alternatives

- Removing `198.18.0.0/15` from SSRF protection.
- Treating a fake-IP address as proof that the hostname is public.
- Following automatic redirects without revalidation.
- Using plain HTML URL regexes as the ordered-image extractor.
- Requiring the user to upload screenshots or paste the post body.

## Remaining risks

- Observed browser network order is not yet proven to equal carousel source
  order; task 8.5 must derive order from the post state/DOM and deduplicate hashes.
- Xiaohongshu may require session-specific headers or change page structure.
- The sidecar increases resource use and platform-policy exposure.
- A remotely hosted deployment needs a separately reviewed proxy/egress design;
  the loopback pattern is approved only for the current local MVP profile.
