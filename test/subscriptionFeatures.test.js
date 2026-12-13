const test = require("node:test");
const assert = require("node:assert/strict");
const {
  FEATURES,
  PLAN_FEATURES,
  normalizeFeatureIds,
  calculateCustomMonthlyNgn,
  allocateNgn
} = require("../config/subscriptionFeatures");

test("catalogue contains unique feature identifiers", () => {
  const ids = FEATURES.map(feature => feature.id);
  assert.equal(ids.length, new Set(ids).size);
  assert.equal(ids.length, 19);
});

test("custom plan with every module matches Professional pricing", () => {
  const allIds = FEATURES.map(feature => feature.id);
  assert.equal(calculateCustomMonthlyNgn(allIds), 50000);
  assert.equal(calculateCustomMonthlyNgn(allIds) * 12, 600000);
});

test("single module selection is accepted", () => {
  assert.deepEqual(normalizeFeatureIds("library"), ["library"]);
  assert.equal(calculateCustomMonthlyNgn(["library"]), 3000);
});

test("unknown and duplicate module identifiers are safely normalized", () => {
  assert.deepEqual(normalizeFeatureIds(["library", "library", "not-a-module"]), ["library"]);
});

test("fixed plans are progressively inclusive", () => {
  assert.ok(PLAN_FEATURES.starter.length < PLAN_FEATURES.growth.length);
  assert.ok(PLAN_FEATURES.growth.length < PLAN_FEATURES.professional.length);
  assert.equal(PLAN_FEATURES.professional.length, FEATURES.length);
});

test("allocation reconciles exactly to the subscription amount", () => {
  for (const total of [10000, 25000, 50000, 120000, 300000, 600000, 123457]) {
    const rows = allocateNgn(total, FEATURES.map(feature => feature.id));
    assert.equal(rows.reduce((sum, row) => sum + row.amountNgn, 0), total);
  }
});

test("allocation includes only selected modules", () => {
  const rows = allocateNgn(25000, ["library", "attendance"]);
  assert.deepEqual(rows.map(row => row.featureId).sort(), ["attendance", "library"]);
  assert.equal(rows.reduce((sum, row) => sum + row.amountNgn, 0), 25000);
});
