const securityHeaders = (options = {}) => (req, res, next) => {
  const production = (options.nodeEnv || process.env.NODE_ENV) === "production";

  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("X-Permitted-Cross-Domain-Policies", "none");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.removeHeader("X-Powered-By");

  // Enable HSTS only in production. Do not add includeSubDomains until every
  // subdomain is confirmed to support HTTPS.
  if (production) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000");
  }

  next();
};

module.exports = { securityHeaders };
