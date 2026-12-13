# Phase 22 — Feature Plans and Custom Subscription Pricing

## Fixed plan prices

These exact amounts are the built-in defaults. You can also set or override them in the server environment (NGN, not kobo):

```env
EDUVERA_PLAN_STARTER_MONTHLY_NGN=10000
EDUVERA_PLAN_STARTER_ANNUAL_NGN=120000
EDUVERA_PLAN_GROWTH_MONTHLY_NGN=25000
EDUVERA_PLAN_GROWTH_ANNUAL_NGN=300000
EDUVERA_PLAN_PROFESSIONAL_MONTHLY_NGN=50000
EDUVERA_PLAN_PROFESSIONAL_ANNUAL_NGN=600000
```

Annual billing is 12 times the monthly amount, matching the supplied prices.

## Plan entitlements

- Starter includes core school administration, students, classes/subjects, teachers, attendance, timetable, examinations/results, finance, student/parent portals, academic operations and hostel.
- Growth includes Starter plus communications, transport, physical library, digital library and staff HR/leave.
- Professional includes every module in the Eduvera catalogue.
- Custom lets the school administrator select any combination of modules.

The billing page displays a complete feature matrix. Included fixed-plan modules show as included; excluded modules show as locked. The server checks module entitlements on protected module routes, not just in the page UI.

## Custom module pricing

Custom pricing is the sum of the selected modules' monthly NGN rates. Annual custom pricing is the monthly total multiplied by 12. Selecting all modules totals ₦50,000/month or ₦600,000/year, matching Professional. Module rates are maintained in `config/subscriptionFeatures.js`.

## Subscription allocation

For every verified payment, Eduvera distributes the paid amount across the modules enabled by that plan, proportionally to each module's configured monthly rate. Largest-remainder rounding ensures the allocations sum exactly to the amount paid. The payment record and current school subscription store the selected modules and allocation breakdown.

This is an internal allocation ledger/report. It does not automatically move money between bank accounts or initiate payouts.

## Payment and entitlement safety

- Checkout amount and selected modules are recalculated on the server; browser totals are display-only.
- Paystack transaction verification must succeed before plan entitlements are saved.
- Payment references are unique to prevent duplicate payment records.
- Custom selections are validated against the server's feature catalogue.
- A subscription's active modules are enforced by server-side route middleware.
- Paystack secrets must remain in server environment variables; never commit them.

## Validation still required

Use Paystack test mode to exercise monthly and annual checkout for each fixed plan, custom checkout with one module and multiple modules, callback verification, webhook delivery, duplicate webhook delivery, and locked-module access for each role. Do not use live payment credentials until the test flow has been verified.
