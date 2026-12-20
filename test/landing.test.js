const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

process.env.NODE_ENV = "test";
process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/eduvera_test";
process.env.JWT_SECRET = "a-random-test-secret-with-more-than-32-bytes";
process.env.APP_URL = "http://localhost:3000";

const { app } = require("../app");

async function withServer(run) {
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const address = server.address();
  try {
    await run("http://127.0.0.1:" + address.port);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("landing page exposes accessible structure and metadata", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(baseUrl + "/");
    const html = await response.text();
    assert.equal(response.status, 200);
    assert.match(html, /<meta name="description"/);
    assert.match(html, /<link rel="canonical"/);
    assert.match(html, /Skip to main content/);
    assert.match(html, /aria-expanded="false"/);
    assert.match(html, /aria-controls="primary-navigation"/);
    assert.match(html, /Illustrative product demo/);
    assert.match(html, /role="img"/);
    assert.ok(html.includes('href="/pricing"'));
    assert.ok(html.includes('href="/blog"'));
    assert.ok(html.includes('href="/faq"'));
  });
});

test("draft privacy and terms routes render", async () => {
  await withServer(async (baseUrl) => {
    for (const route of ["/privacy", "/terms"]) {
      const response = await fetch(baseUrl + route);
      const html = await response.text();
      assert.equal(response.status, 200);
      assert.match(html, /owner review required/i);
      assert.match(html, /<meta name="robots" content="noindex,nofollow"/);
    }
  });
});

test("development scripts and landing assets are present", () => {
  const packageJson = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "package.json"), "utf8"));
  assert.equal(packageJson.scripts.start, "node app.js");
  assert.equal(packageJson.scripts.dev, "node --watch app.js");
  assert.equal(packageJson.scripts["db:check"], "node config/dbDiagnostics.js");

  const css = fs.readFileSync(path.join(__dirname, "..", "public", "css", "style.css"), "utf8");
  const js = fs.readFileSync(path.join(__dirname, "..", "public", "js", "app.js"), "utf8");
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /:focus-visible/);
  assert.match(js, /aria-expanded/);
  assert.match(js, /Escape/);
});


test("public information and blog index pages render", async () => {
  await withServer(async (baseUrl) => {
    for (const route of ["/how-it-works", "/register-guide", "/pricing", "/faq", "/about", "/contact", "/blog"]) {
      const response = await fetch(baseUrl + route);
      const html = await response.text();
      assert.equal(response.status, 200, route + " should render");
      assert.match(html, /Eduvera/);
      assert.match(html, /primary-navigation/);
      assert.match(html, /site-footer/);
    }
  });
});
