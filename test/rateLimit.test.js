const test = require("node:test");
const assert = require("node:assert/strict");
const { createRateLimiter } = require("../middleware/rateLimit");

function runLimiter(limiter, ip = "203.0.113.10") {
  const headers = {};
  let statusCode = null;
  let message = null;
  let nextCalled = false;

  const res = {
    set(name, value) {
      headers[name] = value;
      return this;
    },
    status(code) {
      statusCode = code;
      return this;
    },
    send(value) {
      message = value;
      return this;
    }
  };

  const result = limiter({ ip }, res, () => {
    nextCalled = true;
  });

  return { headers, statusCode, message, nextCalled, result };
}

test("rate limiter allows requests up to the configured maximum", () => {
  let now = 1_000;
  const limiter = createRateLimiter({
    windowMs: 60_000,
    max: 2,
    now: () => now
  });

  const first = runLimiter(limiter);
  const second = runLimiter(limiter);

  assert.equal(first.nextCalled, true);
  assert.equal(second.nextCalled, true);
  assert.equal(second.headers["RateLimit-Remaining"], "0");
});

test("rate limiter rejects requests over the maximum with 429 and Retry-After", () => {
  const limiter = createRateLimiter({
    windowMs: 60_000,
    max: 1,
    now: () => 5_000,
    message: "Please slow down."
  });

  runLimiter(limiter);
  const blocked = runLimiter(limiter);

  assert.equal(blocked.nextCalled, false);
  assert.equal(blocked.statusCode, 429);
  assert.equal(blocked.message, "Please slow down.");
  assert.equal(blocked.headers["Retry-After"], "60");
});

test("rate-limit allowance resets when the time window expires", () => {
  let now = 10_000;
  const limiter = createRateLimiter({
    windowMs: 1_000,
    max: 1,
    now: () => now
  });

  assert.equal(runLimiter(limiter).nextCalled, true);
  assert.equal(runLimiter(limiter).statusCode, 429);

  now += 1_001;
  const afterReset = runLimiter(limiter);

  assert.equal(afterReset.nextCalled, true);
  assert.equal(afterReset.statusCode, null);
});

test("rate limits are tracked separately for different client IP addresses", () => {
  const limiter = createRateLimiter({
    windowMs: 60_000,
    max: 1,
    now: () => 20_000
  });

  assert.equal(runLimiter(limiter, "203.0.113.10").nextCalled, true);
  assert.equal(runLimiter(limiter, "203.0.113.10").statusCode, 429);
  assert.equal(runLimiter(limiter, "203.0.113.11").nextCalled, true);
});

test("invalid rate-limit configuration is rejected", () => {
  assert.throws(() => createRateLimiter({ windowMs: 0 }), /windowMs/);
  assert.throws(() => createRateLimiter({ max: 0 }), /max/);
});
