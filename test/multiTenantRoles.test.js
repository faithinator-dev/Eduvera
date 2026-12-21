const test = require("node:test");
const assert = require("node:assert/strict");

const {
  parseTenantHost,
  RESERVED_SUBDOMAINS
} = require("../middleware/tenant");
const {
  SCHOOL_ROLES,
  STAFF_ROLES,
  PORTAL_ROLES,
  roleCanAccess
} = require("../config/roles");
const User = require("../models/User");
const School = require("../models/School");

test("central Eduvera domain does not resolve as a school tenant", () => {
  assert.deepEqual(
    parseTenantHost("eduvera.com", { APP_BASE_DOMAIN: "eduvera.com" }),
    { isTenantHost: false, subdomain: null }
  );
  assert.equal(
    parseTenantHost("www.eduvera.com", { APP_BASE_DOMAIN: "eduvera.com" }).isTenantHost,
    false
  );
});

test("school subdomains resolve to a single valid slug", () => {
  const result = parseTenantHost("kkbc.eduvera.com:443", {
    APP_BASE_DOMAIN: "eduvera.com"
  });
  assert.equal(result.isTenantHost, true);
  assert.equal(result.subdomain, "kkbc");
  assert.equal(result.invalid, undefined);
});

test("local development supports school.localhost hostnames", () => {
  const result = parseTenantHost("bright-future.localhost:3000", {
    NODE_ENV: "development",
    APP_BASE_DOMAIN: "eduvera.com"
  });
  assert.equal(result.isTenantHost, true);
  assert.equal(result.subdomain, "bright-future");
});

test("reserved and nested hostnames cannot become school tenants", () => {
  assert.equal(RESERVED_SUBDOMAINS.has("admin"), true);
  assert.equal(
    parseTenantHost("admin.eduvera.com", { APP_BASE_DOMAIN: "eduvera.com" }).reserved,
    true
  );

  const nested = parseTenantHost("one.two.eduvera.com", {
    APP_BASE_DOMAIN: "eduvera.com"
  });
  assert.equal(nested.isTenantHost, true);
  assert.equal(nested.invalid, true);
});

test("school Super Admin has school admin permissions but not platform roles", () => {
  assert.equal(roleCanAccess("school_super_admin", ["school_admin"], "/admin/dashboard"), true);
  assert.equal(roleCanAccess("school_admin", ["school_super_admin"], "/admin/roles"), false);
});

test("bursar and librarian have only their specialist admin area", () => {
  assert.equal(roleCanAccess("bursar", ["school_admin"], "/admin/finance"), true);
  assert.equal(roleCanAccess("bursar", ["school_admin"], "/admin/dashboard"), false);
  assert.equal(roleCanAccess("librarian", ["school_admin"], "/admin/library"), true);
  assert.equal(roleCanAccess("librarian", ["school_admin"], "/admin/finance"), false);
});

test("staff portal roles include teacher, sub-teacher, bursar and librarian", () => {
  for (const role of ["teacher", "sub_teacher", "bursar", "librarian"]) {
    assert.equal(STAFF_ROLES.includes(role), true);
    assert.equal(PORTAL_ROLES.staff.includes(role), true);
  }
  assert.equal(PORTAL_ROLES.student.includes("student"), true);
  assert.equal(PORTAL_ROLES.parent.includes("parent"), true);
});

test("user and school schemas support the new roles and tenant settings", () => {
  const userRoles = User.schema.path("role").enumValues;
  for (const role of [
    "school_super_admin",
    "school_admin",
    "teacher",
    "sub_teacher",
    "bursar",
    "librarian",
    "student",
    "parent"
  ]) {
    assert.equal(userRoles.includes(role), true, role + " should be a valid role");
    assert.equal(SCHOOL_ROLES.includes(role), true, role + " should be an assignable school role");
  }

  assert.equal(School.schema.path("subdomain").options.unique, true);
  assert.equal(School.schema.path("portalSettings.homepageMode").enumValues.includes("portal-only"), true);
});
