const test = require("node:test");
const assert = require("node:assert/strict");
const { csrfProtection, createToken, isValidToken, injectCsrfFields } = require("../middleware/csrf");

const SECRET = "test-secret-that-is-at-least-32-characters-long";

function run(method, { cookie, body, header, path = "/update" } = {}) {
  let statusCode = null;
  let sent = null;
  let nextCalled = false;
  const headers = {};
  const req = {
    method,
    path,
    body: body || {},
    cookies: cookie ? { ed_csrf: cookie } : {},
    get(name) { return name.toLowerCase() === "x-csrf-token" ? header : undefined; }
  };
  const res = {
    locals: {},
    cookie(name, value, options) { headers.cookie = { name, value, options }; return this; },
    status(code) { statusCode = code; return this; },
    send(value) { sent = value; return this; },
    get() { return "text/html; charset=utf-8"; }
  };
  csrfProtection({ secret: SECRET })(req, res, () => { nextCalled = true; });
  return { req, res, headers, statusCode, sent, nextCalled };
}

test("signed CSRF tokens validate and reject tampering", () => {
  const token = createToken(SECRET);
  assert.equal(isValidToken(token, SECRET), true);
  assert.equal(isValidToken(token + "x", SECRET), false);
  assert.equal(isValidToken(token, "a-different-secret-that-is-long-enough"), false);
});

test("safe requests receive a signed HttpOnly CSRF cookie", () => {
  const result = run("GET");
  assert.equal(result.nextCalled, true);
  assert.equal(result.headers.cookie.name, "ed_csrf");
  assert.equal(result.headers.cookie.options.httpOnly, true);
  assert.equal(isValidToken(result.headers.cookie.value, SECRET), true);
});

test("state-changing requests reject a missing token", () => {
  const result = run("POST");
  assert.equal(result.nextCalled, false);
  assert.equal(result.statusCode, 403);
});

test("state-changing requests accept matching cookie and form token", () => {
  const token = createToken(SECRET);
  const result = run("POST", { cookie: token, body: { _csrf: token } });
  assert.equal(result.nextCalled, true);
});

test("state-changing requests accept the matching X-CSRF-Token header", () => {
  const token = createToken(SECRET);
  const result = run("PATCH", { cookie: token, header: token });
  assert.equal(result.nextCalled, true);
});

test("state-changing requests reject a mismatched token", () => {
  const result = run("DELETE", { cookie: createToken(SECRET), body: { _csrf: createToken(SECRET) } });
  assert.equal(result.nextCalled, false);
  assert.equal(result.statusCode, 403);
});

test("Paystack webhook is excluded from browser CSRF checks", () => {
  const result = run("POST", { path: "/billing/paystack/webhook" });
  assert.equal(result.nextCalled, true);
});

test("HTML response injection adds tokens to mutating forms but not GET forms", () => {
  const token = createToken(SECRET);
  const html = '<html><head></head><body><form method="GET"></form><form method="POST" action="/save"></form></body></html>';
  const result = injectCsrfFields(html, token);
  assert.match(result, new RegExp('<meta name="csrf-token" content="' + token + '">'));
  assert.equal((result.match(/name="_csrf"/g) || []).length, 1);
});
