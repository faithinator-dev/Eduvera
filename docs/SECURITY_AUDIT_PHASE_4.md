# Security Audit — Phase 4: CSRF Protection

## Status

Implemented signed double-submit CSRF protection for browser state-changing requests.

## Controls

- Issues a cryptographically random CSRF token signed with HMAC-SHA256 using `JWT_SECRET`.
- Stores the signed token in an HttpOnly, SameSite=Lax cookie; Secure is enabled in production.
- Requires a matching token in a form field named `_csrf` or the `X-CSRF-Token` request header for POST, PUT, PATCH and DELETE.
- Automatically injects a hidden token field into rendered HTML forms using those state-changing methods and adds a `csrf-token` meta tag for same-origin JavaScript requests.
- Leaves GET, HEAD and OPTIONS requests outside token validation.
- Excludes the Paystack webhook endpoint because it authenticates requests using Paystack's HMAC signature over the raw request body.

## Operational notes

- The application must have a strong `JWT_SECRET` configured. The CSRF middleware fails closed when the secret is missing or shorter than 32 characters.
- JavaScript that performs state-changing same-origin requests should read the `csrf-token` meta tag and send its value in the `X-CSRF-Token` header.
- The token is tied to the browser cookie and is not an authentication credential.
- This is application-layer CSRF protection; it does not replace authorization, input validation, rate limiting, or secure cookie configuration.
- Verify that production reverse-proxy and HTTPS settings are correct so Secure cookies are delivered as intended.

## Verification

Automated tests cover token signing/tampering, cookie issuance, missing and mismatched tokens, matching form/header tokens, safe methods, webhook exclusion, and HTML form injection.

The audit is source-level and automated-test based; it is not a penetration test. Run the full project test suite and manually verify representative school-admin, teacher, student/parent portal, admissions, logout and billing workflows before production release.
