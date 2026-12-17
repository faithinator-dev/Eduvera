const crypto = require("crypto");

const COOKIE_NAME = "ed_csrf";
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const WEBHOOK_PATHS = new Set(["/billing/paystack/webhook"]);

const sign = (value, secret) =>
  crypto.createHmac("sha256", secret).update(value).digest("hex");

const createToken = (secret) => {
  const nonce = crypto.randomBytes(32).toString("hex");
  return nonce + "." + sign(nonce, secret);
};

const isValidToken = (token, secret) => {
  if (typeof token !== "string") return false;
  const parts = token.split(".");
  if (
    parts.length !== 2 ||
    !/^[a-f0-9]{64}$/.test(parts[0]) ||
    !/^[a-f0-9]{64}$/.test(parts[1])
  )
    return false;
  const expected = Buffer.from(sign(parts[0], secret), "hex");
  const supplied = Buffer.from(parts[1], "hex");
  return (
    expected.length === supplied.length &&
    crypto.timingSafeEqual(expected, supplied)
  );
};

const injectCsrfFields = (html, token) => {
  const meta = '<meta name="csrf-token" content="' + token + '">';
  let output = html.replace(/<\/head\s*>/i, meta + "</head>");
  output = output.replace(/<form\b([^>]*)>/gi, (match, attributes) => {
    const method =
      attributes.match(/\bmethod\s*=\s*["']?([^\s"' >]+)/i)?.[1] || "get";
    if (!["post", "put", "patch", "delete"].includes(method.toLowerCase()))
      return match;
    if (/\bname\s*=\s*["']?_csrf["']?/i.test(match)) return match;
    return match + '<input type="hidden" name="_csrf" value="' + token + '">';
  });
  return output;
};

const csrfProtection =
  (options = {}) =>
  (req, res, next) => {
    const secret = options.secret || process.env.JWT_SECRET;
    if (!secret || String(secret).length < 32) {
      return res.status(500).send("CSRF protection is not configured.");
    }

    let token = req.cookies?.[COOKIE_NAME];
    if (!isValidToken(token, secret)) {
      token = createToken(secret);
      res.cookie(COOKIE_NAME, token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 12 * 60 * 60 * 1000,
      });
    }

    res.locals.csrfToken = token;

    const originalSend = res.send;

    res.send = function sendWithCsrf(body) {
      const contentType = String(this.get("Content-Type") || "");

      const isHtml =
        contentType.includes("text/html") ||
        (typeof body === "string" &&
          /^\s*(?:<!doctype\s+html|<html\b)/i.test(body));

      if (typeof body === "string" && isHtml) {
        body = injectCsrfFields(body, token);
      }

      return originalSend.call(this, body);
    };

    if (SAFE_METHODS.has(req.method) || WEBHOOK_PATHS.has(req.path))
      return next();

    const submitted = req.body?._csrf || req.get("x-csrf-token");
    if (!isValidToken(token, secret) || typeof submitted !== "string") {
      return res
        .status(403)
        .send(
          "Your session security token is missing or expired. Refresh the page and try again.",
        );
    }

    const expected = Buffer.from(token);
    const actual = Buffer.from(submitted);
    if (
      expected.length !== actual.length ||
      !crypto.timingSafeEqual(expected, actual)
    ) {
      return res
        .status(403)
        .send(
          "Your session security token is invalid. Refresh the page and try again.",
        );
    }

    return next();
  };

module.exports = {
  csrfProtection,
  createToken,
  isValidToken,
  injectCsrfFields,
};
