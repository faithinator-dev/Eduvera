const REQUIRED = ["MONGODB_URI", "JWT_SECRET"];

function validateEnvironment(env = process.env) {
  const errors = [];
  const warnings = [];
  const nodeEnv = String(env.NODE_ENV || "development").trim().toLowerCase();
  const production = nodeEnv === "production";

  for (const key of REQUIRED) {
    if (typeof env[key] !== "string" || !env[key].trim()) {
      errors.push(key + " is required.");
    }
  }

  if (typeof env.MONGODB_URI === "string" && env.MONGODB_URI.trim()) {
    if (!/^mongodb(?:\+srv)?:\/\//i.test(env.MONGODB_URI.trim())) {
      errors.push("MONGODB_URI must use the mongodb:// or mongodb+srv:// protocol.");
    }
    if (env.MONGODB_URI !== env.MONGODB_URI.trim()) {
      errors.push("MONGODB_URI must not contain leading or trailing whitespace.");
    }
  }

  if (typeof env.JWT_SECRET === "string" && env.JWT_SECRET) {
    if (env.JWT_SECRET !== env.JWT_SECRET.trim()) {
      errors.push("JWT_SECRET must not contain leading or trailing whitespace.");
    } else if (Buffer.byteLength(env.JWT_SECRET, "utf8") < 32) {
      errors.push("JWT_SECRET must contain at least 32 bytes. Use a randomly generated secret.");
    } else if (/^(change.?me|secret|password|your.?jwt.?secret|example)/i.test(env.JWT_SECRET)) {
      errors.push("JWT_SECRET appears to be a placeholder. Replace it with a randomly generated secret.");
    }
  }

  if (env.PORT !== undefined && String(env.PORT).trim() !== "") {
    const port = Number(env.PORT);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      errors.push("PORT must be an integer between 1 and 65535.");
    }
  }

  if (env.MONGODB_SERVER_SELECTION_TIMEOUT_MS !== undefined && String(env.MONGODB_SERVER_SELECTION_TIMEOUT_MS).trim() !== "") {
    const timeout = Number(env.MONGODB_SERVER_SELECTION_TIMEOUT_MS);
    if (!Number.isInteger(timeout) || timeout < 1000 || timeout > 120000) {
      errors.push("MONGODB_SERVER_SELECTION_TIMEOUT_MS must be an integer between 1000 and 120000.");
    }
  }

  if (env.APP_URL) {
    try {
      const appUrl = new URL(env.APP_URL);
      if (!["http:", "https:"].includes(appUrl.protocol)) {
        errors.push("APP_URL must use HTTP or HTTPS.");
      }
      if (production && appUrl.protocol !== "https:") {
        errors.push("APP_URL must use HTTPS when NODE_ENV=production.");
      }
      if (appUrl.username || appUrl.password) {
        errors.push("APP_URL must not contain embedded credentials.");
      }
    } catch {
      errors.push("APP_URL must be a valid absolute URL.");
    }
  } else if (production) {
    errors.push("APP_URL is required when NODE_ENV=production so payment callbacks use a trusted canonical URL.");
  }

  if (env.PAYSTACK_SECRET_KEY && !/^sk_(test|live)_[A-Za-z0-9]+$/.test(env.PAYSTACK_SECRET_KEY)) {
    errors.push("PAYSTACK_SECRET_KEY does not match the expected Paystack secret-key format.");
  } else if (!env.PAYSTACK_SECRET_KEY) {
    warnings.push("PAYSTACK_SECRET_KEY is not configured; online subscription payments will remain unavailable.");
  }

  if (!["development", "test", "production"].includes(nodeEnv)) {
    warnings.push("NODE_ENV is set to an uncommon value: " + nodeEnv + ".");
  }

  return { errors, warnings };
}

module.exports = { validateEnvironment };
