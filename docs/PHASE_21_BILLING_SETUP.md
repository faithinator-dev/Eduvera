# Eduvera Phase 21 — Billing Setup

Eduvera subscriptions are paid-only. There is no free tier or trial.

## Required server environment

Keep these values in the deployment provider's environment settings or a local, untracked .env file. Never commit live secrets.

```env
APP_URL=https://your-eduvera-domain.example
PAYSTACK_SECRET_KEY=sk_test_or_live_secret_from_paystack

EDUVERA_PLAN_STARTER_MONTHLY_NGN=
EDUVERA_PLAN_STARTER_ANNUAL_NGN=
EDUVERA_PLAN_GROWTH_MONTHLY_NGN=
EDUVERA_PLAN_GROWTH_ANNUAL_NGN=
EDUVERA_PLAN_PROFESSIONAL_MONTHLY_NGN=
EDUVERA_PLAN_PROFESSIONAL_ANNUAL_NGN=
```

- Replace APP_URL with the public HTTPS origin of the deployed Eduvera app.
- Use Paystack test credentials while testing, then switch to live credentials only after successful end-to-end verification.
- Enter plan prices as NGN amounts (for example, 25000 means ₦25,000). The application converts them to kobo for Paystack.
- All six monthly and annual prices must be configured before the self-service checkout buttons become available.
- Custom / Enterprise pricing is quoted separately; schools can submit a custom-plan request from the billing page.

## Paystack dashboard

Configure the webhook URL as:

`https://your-eduvera-domain.example/billing/paystack/webhook`

The webhook must use the same Paystack environment and secret key as the application. Paystack sends signed events; Eduvera validates the HMAC signature before processing a successful charge event. The browser callback independently verifies the transaction against Paystack before enabling the subscription.

## Current billing behaviour

- New school registrations create a pending subscription and send the school administrator to /admin/subscription.
- A successful, verified payment activates the selected plan for one month or one year.
- Early renewals extend from the existing active expiry date.
- Expired or unpaid schools can still access the billing page to pay.
- Renewal is currently manual. Automatic recurring charges are not configured.
- The application stores payment references and billing metadata, not card numbers or bank credentials.

## Before going live

1. Configure test-mode plan prices and Paystack test secret.
2. Complete registration, checkout, callback, webhook and duplicate-event tests.
3. Confirm the correct public APP_URL and webhook endpoint.
4. Review final plan prices, included features, student/staff limits and support terms.
5. Switch to live Paystack credentials only after test verification.
