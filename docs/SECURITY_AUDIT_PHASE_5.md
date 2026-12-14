# Security Audit — Phase 5: Environment Validation

## Status

Startup validation is implemented for security-critical environment configuration.

## Required configuration

- `MONGODB_URI`: must be present and use `mongodb://` or `mongodb+srv://`.
- `JWT_SECRET`: must be present, contain at least 32 UTF-8 bytes, and not be a common placeholder.

## Conditional and optional configuration

- `APP_URL`: when supplied, must be an absolute HTTP(S) URL. It is required to use HTTPS in production and is mandatory when `NODE_ENV=production`, because Paystack callback URLs should use a canonical deployment origin.
- `PORT`: when supplied, must be an integer from 1 through 65535.
- `PAYSTACK_SECRET_KEY`: if supplied, must match Paystack's `sk_test_...` or `sk_live_...` secret-key format. If absent, startup continues with a warning and online subscription payments remain unavailable.
- Unknown `NODE_ENV` values produce a warning rather than stopping the app.

## Failure behavior

The application exits before connecting to MongoDB or opening its HTTP listener if required or conditional configuration is invalid. Diagnostics name the missing or invalid variable but never print secret values.

## Verification

Automated tests cover missing values, MongoDB URI protocol, JWT secret strength and placeholders, port range, production APP_URL requirements, Paystack key format, and optional payment configuration.

This is configuration validation, not a check that credentials are accepted by MongoDB or Paystack. Production deployment settings and provider connectivity must still be verified in the deployment environment.
