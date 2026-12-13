# Security Audit — Phase 3: Login Privacy and Subscription Feature Access

**Status:** Implemented; local test execution pending.

## SEC-003 — Consistent login failures and safer logs

- Unknown email, incorrect password, inactive account, and ambiguous duplicate sign-in email now return the same HTTP 401 response and message: `Invalid email or password.`
- Login logs no longer include submitted email addresses or distinguish unknown-user and wrong-password events.
- Successful login logs use a generic event label.
- Unexpected login errors log the error class rather than the full error object.

This reduces account-enumeration signals and avoids placing login identifiers in routine application logs. Missing required fields still receive a validation message.

## Subscription feature access

The existing server-side subscription gate remains authoritative. A school can only open modules included in its active fixed plan or explicitly selected in its Custom plan.

When a school administrator opens a module that is not included:
- Access is blocked before the feature route handler runs.
- The administrator is redirected to Subscription & Billing with the locked feature identifier.
- The billing page identifies the exact missing module and explains that the current plan remains unchanged.
- The page explicitly states that opening the billing page does not charge the school. A payment is only initiated if the administrator chooses a plan and submits checkout.

Teachers and other non-admin users receive HTTP 403 with the name of the unavailable module and are told to contact their school administrator.

No automatic upgrade, add-on purchase, or payment is triggered by clicking a locked feature.

## Tests added

- `test/loginSecurity.test.js`: checks that unknown-email and incorrect-password attempts produce the same generic response.
- `test/featureAccess.test.js`: checks blocked admin access, non-admin messaging, included features, and Custom-plan feature selection.

## Verification

Run:

```powershell
npm test
```

This is a source-code implementation record. Local test execution and deployed-environment verification are still pending.
