# Security Policy

## Reporting

Do not open a public issue containing API keys, cookies, share tokens, complete
access-bearing URLs, source images or private knowledge-card content.

If a credential is accidentally committed, revoke it first and then remove it
from Git history. Deleting only the latest file is not sufficient.

## Local configuration

- Keep credentials in `.env`; the file is ignored by Git.
- Use only a credential-free loopback HTTP proxy URL for browser acquisition.
- Do not weaken the SSRF rules to accommodate a proxy or TUN environment.
- Treat complete Xiaohongshu share text and query parameters as ephemeral.

## Public-demo limitations

This project is not production-hardened. It does not include authentication,
multi-user isolation, permanent data erasure, rate-limit governance or a
production secrets manager.
