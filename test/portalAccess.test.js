const test = require("node:test");
const assert = require("node:assert/strict");
const { filterParentLinksToSchool } = require("../utils/portalAccess");

test("parent portal keeps only populated students belonging to the current school", () => {
  const links = [
    { student: { _id: "student-a", school: "school-a", firstName: "Ada" } },
    { student: { _id: "student-b", school: "school-b", firstName: "Bola" } },
    { student: null },
    {},
  ];
  const visible = filterParentLinksToSchool(links, "school-a");
  assert.equal(visible.length, 1);
  assert.equal(visible[0].student._id, "student-a");
});

test("parent portal accepts ObjectId-like school references", () => {
  const schoolId = { toString: () => "school-a" };
  const studentSchool = { toString: () => "school-a" };
  const visible = filterParentLinksToSchool([
    { student: { _id: "student-a", school: studentSchool } },
  ], schoolId);
  assert.equal(visible.length, 1);
});

test("missing school context fails closed", () => {
  assert.deepEqual(filterParentLinksToSchool([
    { student: { _id: "student-a", school: "school-a" } },
  ], null), []);
});
