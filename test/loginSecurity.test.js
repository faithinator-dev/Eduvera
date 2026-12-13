const test = require("node:test");
const assert = require("node:assert/strict");
const User = require("../models/User");
const authRouter = require("../routes/auth");

const loginRoute = authRouter.stack.find(
  layer => layer.route?.path === "/login" && layer.route.methods.post
);
const loginHandler = loginRoute?.route.stack.at(-1)?.handle;

async function attemptLogin(matchingUsers) {
  const originalFind = User.find;
  let statusCode = null;
  let rendered = null;

  User.find = () => ({
    limit() { return this; },
    select: async () => matchingUsers
  });

  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    render(view, data) {
      rendered = { view, data };
      return this;
    }
  };

  try {
    await loginHandler(
      { body: { email: "private@example.test", password: "wrong-password" } },
      res
    );
  } finally {
    User.find = originalFind;
  }

  return { statusCode, rendered };
}

test("unknown email and incorrect password return the same generic login error", async () => {
  const unknownAccount = await attemptLogin([]);
  const wrongPassword = await attemptLogin([{
    isActive: true,
    comparePassword: async () => false
  }]);

  assert.equal(unknownAccount.statusCode, 401);
  assert.equal(wrongPassword.statusCode, 401);
  assert.equal(unknownAccount.rendered.view, "auth/login");
  assert.equal(wrongPassword.rendered.view, "auth/login");
  assert.equal(unknownAccount.rendered.data.error, "Invalid email or password.");
  assert.equal(wrongPassword.rendered.data.error, "Invalid email or password.");
});
