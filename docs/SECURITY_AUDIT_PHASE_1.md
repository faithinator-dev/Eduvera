# Eduvera Security Audit — Phase 1

**Review date:** 2026-12-13  
**Repository:** `faithinator-dev/Eduvera`  
**Branch reviewed:** `main`  
**Review type:** Static source-code review (not a penetration test)

## Scope reviewed

- Express application middleware and route registration
- JWT authentication and authorization middleware
- User and School schemas
- Login, school registration and logout flows
- School-scoped student/parent portal data access
- Public admissions application and tracking endpoints
- Digital-library upload and file-serving routes
- Subscription checkout, Paystack callback and webhook
- Existing automated test coverage

## Findings

### SEC-001 — Suspended schools are not rejected by central authentication middleware

**Severity: High**

**Evidence:** `middleware/auth.js` loads the school using `School.findById(user.school).select("subscription status")`, but the middleware only checks whether the school exists and whether its subscription is active. It does not reject `school.status === "suspended"` (or other non-active school states).

**Impact:** If a school is suspended while its subscription remains active, its existing users may continue accessing protected routes.

**Recommendation:** Enforce the school status centrally in `protect`. Explicitly define which statuses may access the app. Return a clear 403 response for suspended schools, while preserving a carefully designed support/recovery path if one is needed.

### SEC-002 — Public authentication and admission endpoints have no visible rate limiting

**Severity: High**

**Evidence:** `app.js` and `routes/auth.js` contain no rate-limiting middleware. Public endpoints include `POST /login`, `POST /register-school`, `POST /admissions/apply` and `POST /admissions/track`.

**Impact:** Repeated login attempts, automated account-registration submissions and high-volume admission submissions/tracking requests may consume resources or enable password guessing and abuse.

**Recommendation:** Add endpoint-specific rate limits, with stricter controls for login and admission tracking. Use a shared store (rather than only process memory) when deploying multiple instances. Return consistent retry guidance and avoid locking out legitimate users too aggressively.

### SEC-003 — Login responses disclose account existence and logs contain email addresses

**Severity: Medium**

**Evidence:** `routes/auth.js` returns different messages for an unknown email and an incorrect password. It also logs login attempt, user-not-found and password-failure messages with the submitted email.

**Impact:** The response differences can be used for account enumeration. Email addresses in routine authentication logs increase unnecessary exposure of personal information.

**Recommendation:** Use one generic authentication failure message for unknown accounts and incorrect passwords. Remove email addresses and other unnecessary personal data from routine login logs.

### SEC-004 — No explicit CSRF-token protection was found for state-changing browser forms

**Severity: Medium**

**Evidence:** `app.js` does not register CSRF middleware, and the inspected POST form routes do not show CSRF-token validation. The authentication cookie uses `SameSite=Lax`, which is a useful additional control but is not a replacement for a complete CSRF strategy.

**Impact:** Browser-authenticated state-changing requests have less defense in depth against cross-site request forgery.

**Recommendation:** Introduce CSRF protection compatible with the app's EJS forms and JSON requests. Add tokens to state-changing forms and validate them server-side. Keep SameSite cookie settings as an additional control.

### SEC-005 — Security-critical environment configuration is not validated at startup

**Severity: Medium**

**Evidence:** `routes/auth.js` signs JWTs using `process.env.JWT_SECRET`, while `app.js` starts the HTTP listener without an explicit startup check for required secrets or production configuration.

**Impact:** Missing or weak deployment secrets can cause authentication failures or unsafe configuration. The issue may only become visible when a user attempts to log in.

**Recommendation:** Validate required environment variables before accepting traffic. Require a sufficiently strong JWT secret, database URI and production payment configuration where applicable. Never commit secret values.

## Positive controls observed

- JWTs expire after seven days.
- The authentication cookie is `HttpOnly`, uses `SameSite=Lax`, and sets `Secure` in production.
- Passwords are hashed with bcryptjs using 12 salt rounds.
- User accounts have active/inactive state checks in authentication middleware.
- The reviewed admin routes generally use both `protect` and role authorization.
- Many inspected data queries explicitly scope records by `school`.
- Student and parent portal lookups bind records to the authenticated user or active parent-student relationship.
- Digital-library file routes check the book's school before streaming the file.
- The Paystack webhook validates its HMAC signature with a timing-safe comparison; subscription activation checks currency, amount, metadata and duplicate payment references.
- Admission tracking codes are generated using 16 cryptographically random bytes.

## Test coverage and limitations

The repository currently contains a subscription-feature test file, but no dedicated automated tests were found for authentication, school isolation, role enforcement, CSRF, rate limiting or suspended-school access.

This review was static. It did not execute the application, inspect production configuration, access live school data, or perform penetration testing. Findings should be verified with automated tests and controlled local test accounts before production release.

## Recommended remediation order

1. Fix SEC-001: enforce school status in central authentication middleware.
2. Fix SEC-002: add rate limiting to public endpoints.
3. Fix SEC-003: normalize login failures and remove email-address logging.
4. Fix SEC-005: validate required environment configuration at startup.
5. Fix SEC-004: implement CSRF protection and add regression tests.
6. Add automated cross-school isolation and role-authorization tests.
