const test = require("node:test");
const assert = require("node:assert/strict");
const { securityHeaders } = require("../middleware/securityHeaders");

const createResponse = () => {
  const headers = {};
  const removed = [];
  return {
    headers,
    removed,
    setHeader(name, value) { headers[name] = value; },
    removeHeader(name) { removed.push(name); delete headers[name]; },
  };
};

test("security headers are applied to every request", () => {
  const req = {};
  const res = createResponse();
  let called = false;

  securityHeaders({ nodeEnv: "test" })(req, res, () => { called = true; });

  assert.equal(called, true);
  assert.equal(res.headers["X-Content-Type-Options"], "nosniff");
  assert.equal(res.headers["X-Frame-Options"], "DENY");
  assert.equal(res.headers["Referrer-Policy"], "strict-origin-when-cross-origin");
  assert.equal(res.headers["Permissions-Policy"], "camera=(), microphone=(), geolocation=()");
  assert.equal(res.headers["Cross-Origin-Opener-Policy"], "same-origin");
  assert.ok(res.removed.includes("X-Powered-By"));
  assert.equal(res.headers["Strict-Transport-Security"], undefined);
});

test("HSTS is enabled only in production", () => {
  const res = createResponse();
  securityHeaders({ nodeEnv: "production" })({}, res, () => {});
  assert.equal(res.headers["Strict-Transport-Security"], "max-age=31536000");
});
