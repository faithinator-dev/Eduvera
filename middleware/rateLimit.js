const DEFAULT_MESSAGE = "Too many requests. Please wait a little before trying again.";

function createRateLimiter(options = {}) {
  const windowMs = options.windowMs ?? 15 * 60 * 1000;
  const max = options.max ?? 10;
  const message = options.message || DEFAULT_MESSAGE;
  const keyGenerator = options.keyGenerator || ((req) =>
    req.ip || req.socket?.remoteAddress || "unknown"
  );
  const now = options.now || Date.now;
  const buckets = new Map();
  let requestCount = 0;

  if (!Number.isFinite(windowMs) || windowMs <= 0) {
    throw new TypeError("Rate-limit windowMs must be a positive number.");
  }
  if (!Number.isInteger(max) || max < 1) {
    throw new TypeError("Rate-limit max must be a positive integer.");
  }

  return function rateLimit(req, res, next) {
    const currentTime = now();
    const key = String(keyGenerator(req) || "unknown");
    let bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= currentTime) {
      bucket = { count: 0, resetAt: currentTime + windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    requestCount += 1;

    const remaining = Math.max(0, max - bucket.count);
    const secondsUntilReset = Math.max(1, Math.ceil((bucket.resetAt - currentTime) / 1000));

    res.set("RateLimit-Limit", String(max));
    res.set("RateLimit-Remaining", String(remaining));
    res.set("RateLimit-Reset", String(secondsUntilReset));

    if (bucket.count > max) {
      res.set("Retry-After", String(secondsUntilReset));
      return res.status(429).send(message);
    }

    // Opportunistic cleanup avoids timers keeping the process alive.
    if (requestCount % 500 === 0) {
      for (const [bucketKey, item] of buckets) {
        if (item.resetAt <= currentTime) buckets.delete(bucketKey);
      }
    }

    return next();
  };
}

module.exports = { createRateLimiter };
