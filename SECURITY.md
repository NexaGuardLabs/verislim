# Security Policy

## Supported Versions

| Version | Supported |
| :--- | :--- |
| 1.0.x | ✅ Current |
| < 1.0.0 | ❌ Not supported |

## Security Defaults

VeriSlim ships with secure defaults:

- **Loopback-only binding.** The REST server binds to `127.0.0.1` by default. Bind to another host only behind a firewall or reverse proxy you control.
- **API key required for non-loopback hosts.** When `HOST` is anything other than `127.0.0.1`, the server refuses to start unless `VERISLIM_API_KEY` is set. All `/v1/*` routes then require `Authorization: Bearer <token>`.
- **Constant-time key comparison.** Bearer tokens are compared with SHA-256 hashing plus `crypto.timingSafeEqual` to avoid timing side channels.
- **Opt-in CORS.** CORS is disabled unless `VERISLIM_CORS_ORIGIN` is explicitly configured.
- **Secrets stay out of logs.** API keys and `.env` values are never logged.

## Reporting a Vulnerability

If you discover a security vulnerability in **VeriSlim**, please report it responsibly by emailing **Yogesh Pardhi** at [yogeshpardhi13@gmail.com](mailto:yogeshpardhi13@gmail.com).

Please **do not** open a public GitHub issue for security vulnerabilities.

Include:
- A clear description of the issue and affected component
- Steps to reproduce or a minimal proof-of-concept
- Any suggested remediation (optional)

We will acknowledge receipt within 48 hours and coordinate a fix before public disclosure.
