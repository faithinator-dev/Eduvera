const School = require("../models/School");

const RESERVED_SUBDOMAINS = new Set([
  "www", "api", "admin", "platform", "billing", "support",
  "mail", "status", "docs", "cdn", "assets", "static"
]);

const cleanHost = (value) =>
  String(value || "")
    .split(",")[0]
    .trim()
    .toLowerCase()
    .replace(/:\\d+$/, "");

const parseTenantHost = (host, env = process.env) => {
  const hostname = cleanHost(host);
  const baseDomain = String(env.APP_BASE_DOMAIN || "eduvera.com")
    .trim()
    .toLowerCase()
    .replace(/^https?:\\/\\//, "")
    .replace(/\\/$/, "");

  if (!hostname || hostname === "localhost" || /^\\d{1,3}(\\.\\d{1,3}){3}$/.test(hostname)) {
    return { isTenantHost: false, subdomain: null };
  }

  if (hostname === baseDomain || hostname === "www." + baseDomain) {
    return { isTenantHost: false, subdomain: null };
  }

  let label = null;

  if (env.NODE_ENV !== "production" && hostname.endsWith(".localhost")) {
    label = hostname.slice(0, -".localhost".length);
  } else if (hostname.endsWith("." + baseDomain)) {
    label = hostname.slice(0, -(baseDomain.length + 1));
  } else {
    return { isTenantHost: false, subdomain: null };
  }

  if (!label || label.includes(".")) {
    return { isTenantHost: true, subdomain: null, invalid: true };
  }

  if (RESERVED_SUBDOMAINS.has(label)) {
    return { isTenantHost: false, subdomain: null, reserved: true };
  }

  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) {
    return { isTenantHost: true, subdomain: null, invalid: true };
  }

  return { isTenantHost: true, subdomain: label };
};

const tenantContext = (options = {}) => async (req, res, next) => {
  const parsed = parseTenantHost(req.get("host"), options.env || process.env);

  req.isTenantHost = parsed.isTenantHost;
  req.tenantSlug = parsed.subdomain || null;
  res.locals.tenantMode = parsed.isTenantHost;

  if (!parsed.isTenantHost) return next();

  if (parsed.invalid || !parsed.subdomain) {
    return res.status(404).render("school/not-found", {
      title: "School address not found — Eduvera",
      subdomain: ""
    });
  }

  try {
    const school = await School.findOne({
      $or: [
        { subdomain: parsed.subdomain },
        { slug: parsed.subdomain }
      ]
    });

    if (!school) {
      return res.status(404).render("school/not-found", {
        title: "School not found — Eduvera",
        subdomain: parsed.subdomain
      });
    }

    req.school = school;
    res.locals.school = school;
    return next();
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  RESERVED_SUBDOMAINS,
  parseTenantHost,
  tenantContext
};
