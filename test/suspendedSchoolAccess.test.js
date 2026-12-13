const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const School = require("../models/School");
const { protect } = require("../middleware/auth");

async function runProtect(school, path = "/admin/dashboard") {
  const originalVerify = jwt.verify;
  const originalUserFindById = User.findById;
  const originalSchoolFindById = School.findById;
  const user = {
    _id: "user-1",
    school: "school-1",
    role: "school_admin",
    isActive: true
  };
  let nextCalled = false;
  let statusCode = null;
  let responseMessage = null;

  jwt.verify = () => ({ userId: user._id });
  User.findById = () => ({ select: async () => user });
  School.findById = () => ({ select: async () => school });

  const res = {
    redirect(path) {
      responseMessage = path;
      return this;
    },
    clearCookie() {
      return this;
    },
    status(code) {
      statusCode = code;
      return this;
    },
    send(message) {
      responseMessage = message;
      return this;
    }
  };

  try {
    await protect(
      {
        cookies: { ed_token: "test-token" },
        path,
        originalUrl: path,
      },
      res,
      () => { nextCalled = true; }
    );
  } finally {
    jwt.verify = originalVerify;
    User.findById = originalUserFindById;
    School.findById = originalSchoolFindById;
  }

  return { nextCalled, statusCode, responseMessage };
}

test("suspended school is blocked from protected application routes", async () => {
  const result = await runProtect({
    status: "suspended",
    subscription: {
      status: "active",
      periodEnd: new Date(Date.now() + 86400000),
      plan: "professional"
    }
  });

  assert.equal(result.nextCalled, false);
  assert.equal(result.statusCode, 403);
  assert.match(result.responseMessage, /school account is suspended/i);
});

test("active school with an active subscription can continue", async () => {
  const result = await runProtect({
    status: "active",
    subscription: {
      status: "active",
      periodEnd: new Date(Date.now() + 86400000),
      plan: "professional"
    }
  });

  assert.equal(result.nextCalled, true);
  assert.equal(result.statusCode, null);
});

test("suspended school administrators can still reach subscription billing", async () => {
  const result = await runProtect(
    { status: "suspended", subscription: { status: "active" } },
    "/admin/subscription"
  );

  assert.equal(result.nextCalled, true);
  assert.equal(result.statusCode, null);
});
