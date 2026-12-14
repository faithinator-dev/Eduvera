const test = require("node:test");
const assert = require("node:assert/strict");
const { notFoundHandler, errorHandler } = require("../middleware/errorHandler");

const response = () => ({
  statusCode: 200,
  body: undefined,
  status(code) { this.statusCode = code; return this; },
  send(body) { this.body = body; return this; },
});

test("unknown routes receive a consistent 404 response", () => {
  const res = response();
  notFoundHandler({}, res);
  assert.equal(res.statusCode, 404);
  assert.equal(res.body, "Page not found.");
});

test("unexpected server errors do not expose internal messages", () => {
  const res = response();
  const originalError = console.error;
  console.error = () => {};
  try {
    errorHandler(new Error("mongodb://private-host/secret"), {}, res, () => {});
  } finally {
    console.error = originalError;
  }
  assert.equal(res.statusCode, 500);
  assert.equal(res.body, "Something went wrong. Please try again later.");
  assert.equal(res.body.includes("private-host"), false);
});

test("exposed client errors return their safe message", () => {
  const res = response();
  const originalError = console.error;
  console.error = () => {};
  try {
    const error = new Error("Invalid request.");
    error.statusCode = 400;
    error.expose = true;
    errorHandler(error, {}, res, () => {});
  } finally {
    console.error = originalError;
  }
  assert.equal(res.statusCode, 400);
  assert.equal(res.body, "Invalid request.");
});

test("error handler delegates when response headers were already sent", () => {
  let delegated;
  const res = { headersSent: true };
  errorHandler(new Error("late"), {}, res, (error) => { delegated = error; });
  assert.equal(delegated.message, "late");
});
