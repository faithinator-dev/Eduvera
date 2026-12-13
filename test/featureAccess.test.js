const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const School = require("../models/School");
const { protect } = require("../middleware/auth");

async function runProtectedRoute({ path, role = "school_admin", plan = "starter", featureIds = [] }) {
  const originals = {
    verify: jwt.verify,
    userFindById: User.findById,
    schoolFindById: School.findById
  };
  const user = {
    _id: "user-1",
    school: "school-1",
    role,
    isActive: true
  };
  const school = {
    status: "active",
    subscription: {
      plan,
      featureIds,
      status: "active",
      periodEnd: new Date(Date.now() + 86_400_000)
    }
  };
  let nextCalled = false;
  let statusCode = null;
  let responseMessage = null;

  jwt.verify = () => ({ userId: user._id });
  User.findById = () => ({ select: async () => user });
  School.findById = () => ({ select: async () => school });

  const res = {
    redirect(location) {
      responseMessage = location;
      return this;
    },
    clearCookie() { return this; },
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
      { cookies: { ed_token: "test-token" }, path, originalUrl: path },
      res,
      () => { nextCalled = true; }
    );
  } finally {
    jwt.verify = originals.verify;
    User.findById = originals.userFindById;
    School.findById = originals.schoolFindById;
  }

  return { nextCalled, statusCode, responseMessage };
}

test("school admin is redirected to billing when opening a module outside the current plan", async () => {
  const result = await runProtectedRoute({ path: "/admin/analytics", plan: "starter" });

  assert.equal(result.nextCalled, false);
  assert.equal(result.statusCode, null);
  assert.equal(result.responseMessage, "/admin/subscription?locked=analytics");
});

test("non-admin receives a clear 403 when their school has not subscribed to a module", async () => {
  const result = await runProtectedRoute({
    path: "/teacher/leave",
    role: "teacher",
    plan: "starter"
  });

  assert.equal(result.nextCalled, false);
  assert.equal(result.statusCode, 403);
  assert.match(result.responseMessage, /has not subscribed to Staff HR & Leave Management/i);
});

test("school can open modules included in its active plan", async () => {
  const result = await runProtectedRoute({ path: "/admin/students", plan: "starter" });

  assert.equal(result.nextCalled, true);
  assert.equal(result.statusCode, null);
});

test("custom subscription only unlocks selected feature identifiers", async () => {
  const allowed = await runProtectedRoute({
    path: "/admin/analytics",
    plan: "custom",
    featureIds: ["analytics"]
  });
  const blocked = await runProtectedRoute({
    path: "/admin/analytics",
    plan: "custom",
    featureIds: ["students"]
  });

  assert.equal(allowed.nextCalled, true);
  assert.equal(blocked.nextCalled, false);
  assert.equal(blocked.responseMessage, "/admin/subscription?locked=analytics");
});
