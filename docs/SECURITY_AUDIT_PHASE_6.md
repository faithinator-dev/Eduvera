# Security Audit — Phase 6

## Scope

Phase 6 strengthens HTTP response defaults, authentication-cookie lifecycle, error handling, and startup ordering.

## Changes

### SEC-006 — Browser security headers

Added `middleware/securityHeaders.js` and mounted it before static files and application routes.

Headers include:
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- A restrictive `Permissions-Policy` disabling camera, microphone, and geolocation
- `Cross-Origin-Opener-Policy: same-origin`
- `X-Permitted-Cross-Domain-Policies: none`
- Removal of `X-Powered-By`
- `Strict-Transport-Security: max-age=31536000` in production only

HSTS does not include `includeSubDomains`; that should only be enabled after confirming every subdomain is HTTPS-ready.

A Content Security Policy was intentionally not added in this phase. The existing EJS interface may rely on inline scripts or styles; a strict policy needs a separate inventory and nonce/hash migration to avoid breaking the application.

### SEC-007 — Consistent authentication cookies

Added `config/cookies.js` as the single source for the authentication cookie's attributes:
- HttpOnly
- SameSite=Lax
- Root path
- Secure in production
- Seven-day lifetime

Login and school registration use the shared options. Logout and invalid-session cleanup clear the cookie with matching path and security attributes.

The CSRF cookie retains its existing independent settings and token behavior.

### SEC-008 — Safer error handling

Added centralized 404 and Express error middleware. Unexpected server errors return a generic message rather than internal exception details. Error logs record the error class, not request bodies, database messages, connection strings, or stacks.

School registration now returns a generic failure message for unexpected errors; duplicate-key errors retain a safe user-facing message. Subscription and Paystack route failures no longer expose provider exception messages in redirects or logs. Authentication cleanup logs no longer include exception messages.

### SEC-009 — Database readiness before listening

Added `config/startup.js` to ensure the database connection resolves before the HTTP server starts listening.

The database module no longer terminates the process itself or prints raw connection errors. Startup orchestration logs a generic failure marker and exits with a non-zero process status if the database cannot connect.

## Tests

New automated coverage:
- Security headers in test and production modes.
- Authentication cookie attributes and matching cookie cleanup.
- Safe 404 and server-error responses.
- Error-handler delegation after headers are sent.
- Database connection must succeed before listening.
- Failed database connection must prevent the server from listening and must not log connection details.

Run:

```powershell
npm test
```

## Operational notes

- HSTS is enabled only when `NODE_ENV=production`.
- Do not enable `includeSubDomains` until all subdomains use HTTPS.
- A strict CSP remains a separate task because inline assets must first be inventoried and migrated.
- The current database startup check confirms that the connection succeeds before listening; it does not replace ongoing database monitoring or readiness checks after startup.
- Automated tests are not a penetration test. Browser-based login, logout, registration, billing, webhook, and dashboard smoke tests are still required before production release.
