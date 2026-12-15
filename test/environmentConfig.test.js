const test = require("node:test");
const assert = require("node:assert/strict");
const { validateEnvironment } = require("../config/env");

const validBase = {
  NODE_ENV: "test",
  MONGODB_URI: "mongodb://127.0.0.1:27017/eduvera_test",
  JWT_SECRET: "a-random-test-secret-with-more-than-32-bytes"
};

test("valid required environment configuration passes", () => {
  const result = validateEnvironment(validBase);
  assert.deepEqual(result.errors, []);
});

test("missing MongoDB URI is rejected", () => {
  const result = validateEnvironment({ ...validBase, MONGODB_URI: "" });
  assert.ok(result.errors.some(message => message.includes("MONGODB_URI is required")));
});

test("invalid MongoDB URI protocol is rejected", () => {
  const result = validateEnvironment({ ...validBase, MONGODB_URI: "https://db.example.test" });
  assert.ok(result.errors.some(message => message.includes("MONGODB_URI must use")));
});

test("short and placeholder JWT secrets are rejected", () => {
  const short = validateEnvironment({ ...validBase, JWT_SECRET: "too-short" });
  const placeholder = validateEnvironment({ ...validBase, JWT_SECRET: "your-jwt-secret-change-me-123456789" });
  assert.ok(short.errors.some(message => message.includes("at least 32 bytes")));
  assert.ok(placeholder.errors.some(message => message.includes("placeholder")));
});

test("invalid port values are rejected", () => {
  const result = validateEnvironment({ ...validBase, PORT: "70000" });
  assert.ok(result.errors.some(message => message.includes("PORT must be an integer")));
});

test("invalid MongoDB server-selection timeout is rejected", () => {
  const result = validateEnvironment({ ...validBase, MONGODB_SERVER_SELECTION_TIMEOUT_MS: "100" });
  assert.ok(result.errors.some(message => message.includes("MONGODB_SERVER_SELECTION_TIMEOUT_MS")));
});

test("production requires a valid HTTPS canonical APP_URL", () => {
  const missing = validateEnvironment({ ...validBase, NODE_ENV: "production" });
  const insecure = validateEnvironment({
    ...validBase,
    NODE_ENV: "production",
    APP_URL: "http://eduvera.example.test"
  });
  const valid = validateEnvironment({
    ...validBase,
    NODE_ENV: "production",
    APP_URL: "https://eduvera.example.test"
  });
  assert.ok(missing.errors.some(message => message.includes("APP_URL is required")));
  assert.ok(insecure.errors.some(message => message.includes("APP_URL must use HTTPS")));
  assert.deepEqual(valid.errors, []);
});

test("invalid Paystack secret format is rejected", () => {
  const result = validateEnvironment({ ...validBase, PAYSTACK_SECRET_KEY: "not-a-paystack-key" });
  assert.ok(result.errors.some(message => message.includes("PAYSTACK_SECRET_KEY")));
});

test("missing Paystack key is a warning rather than an application startup error", () => {
  const result = validateEnvironment(validBase);
  assert.deepEqual(result.errors, []);
  assert.ok(result.warnings.some(message => message.includes("online subscription payments")));
});
