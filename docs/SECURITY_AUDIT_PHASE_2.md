# Security Audit — Phase 2: Rate Limiting

**Status:** Implemented; local test execution pending.

## Controls added

The application now applies independent in-memory request limits to the following state-changing public endpoints:

| Endpoint | Maximum | Window |
|---|---:|---:|
| `POST /login` | 10 | 15 minutes |
| `POST /register-school` | 5 | 1 hour |
| `POST /admissions/apply` | 5 | 15 minutes |
| `POST /admissions/track` | 10 | 15 minutes |

Requests above a limit receive HTTP 429, a user-readable message, and a `Retry-After` header. Successful requests include standard `RateLimit-Limit`, `RateLimit-Remaining`, and `RateLimit-Reset` headers.

The limits are independent per endpoint and keyed by the Express client IP address. Login, registration, application submission, and application tracking each have separate counters.

## Implementation

- `middleware/rateLimit.js` contains the reusable fixed-window middleware.
- `routes/auth.js` applies it to login and school registration.
- `routes/admissions.js` applies it to public application submission and tracking.
- `test/rateLimit.test.js` checks thresholds, 429 responses, reset behavior, client-IP isolation, and invalid configuration.

## Deployment limitations and required review

This implementation uses an in-process memory store. It is a useful baseline for a single Node.js process, but counters reset when the process restarts and are not shared between multiple application instances. Before scaling to multiple instances, replace the store with a shared store such as Redis (or another atomic shared counter store).

The key uses `req.ip`. If Eduvera runs behind a reverse proxy, configure Express's `trust proxy` setting to match the actual trusted proxy topology. Do not blindly trust all forwarded headers; an incorrect setting can let clients spoof their apparent IP or cause unrelated users to share one limit bucket.

These controls reduce repeated requests but are not a substitute for monitoring, bot protection, account-level abuse controls, or a distributed rate-limit store.

## Verification

Run locally:

```powershell
npm test
```

This audit entry records implementation only. It does not claim that the tests have passed or that the deployed service has been penetration-tested.
