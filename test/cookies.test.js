const test = require("node:test");
const assert = require("node:assert/strict");
const { authCookieOptions, clearAuthCookie } = require("../config/cookies");

test("authentication cookies are HttpOnly, SameSite=Lax, and scoped to root", () => {
  const options = authCookieOptions({ NODE_ENV: "test" });
  assert.equal(options.httpOnly, true);
  assert.equal(options.sameSite, "lax");
  assert.equal(options.path, "/");
  assert.equal(options.secure, false);
  assert.equal(options.maxAge, 7 * 24 * 60 * 60 * 1000);
});

test("authentication cookies require HTTPS in production", () => {
  assert.equal(authCookieOptions({ NODE_ENV: "production" }).secure, true);
});

test("clearing authentication cookie uses matching security attributes", () => {
  let cleared;
  const response = {
    clearCookie(name, options) { cleared = { name, options }; },
  };

  clearAuthCookie(response, { NODE_ENV: "production" });

  assert.equal(cleared.name, "ed_token");
  assert.equal(cleared.options.httpOnly, true);
  assert.equal(cleared.options.secure, true);
  assert.equal(cleared.options.sameSite, "lax");
  assert.equal(cleared.options.path, "/");
  assert.equal("maxAge" in cleared.options, false);
});
