const test = require("node:test");
const assert = require("node:assert/strict");
const { buildHistoricalClassGroups } = require("../utils/academicHistory");

test("historical roster includes students still enrolled in the selected session", () => {
  const groups = buildHistoricalClassGroups({
    classes: [{ _id: "class-1", name: "JSS 1", section: "A" }],
    currentStudents: [
      {
        _id: "student-1",
        firstName: "Ada",
        lastName: "Ayo",
        admissionNumber: "EDU-001",
        status: "active",
        class: { _id: "class-1", name: "JSS 1", section: "A" },
      },
    ],
  });

  assert.equal(groups.length, 1);
  assert.equal(groups[0].name, "JSS 1 A");
  assert.equal(groups[0].students.length, 1);
  assert.equal(groups[0].students[0].id, "student-1");
  assert.equal(groups[0].students[0].source, "enrollment");
});

test("historical roster restores a student's previous class from promotion history", () => {
  const groups = buildHistoricalClassGroups({
    classes: [{ _id: "class-2", name: "JSS 2", section: "B" }],
    promotions: [
      {
        fromClass: { _id: "class-1", name: "JSS 1", section: "A" },
        fromClassName: "JSS 1 A",
        student: {
          _id: "student-1",
          firstName: "Ada",
          lastName: "Ayo",
          admissionNumber: "EDU-001",
          status: "active",
        },
      },
    ],
  });

  const priorClass = groups.find((group) => group.name === "JSS 1 A");
  assert.ok(priorClass);
  assert.equal(priorClass.students.length, 1);
  assert.equal(priorClass.students[0].source, "promotion");
});

test("historical roster avoids duplicate entries within the same class", () => {
  const student = {
    _id: "student-1",
    firstName: "Ada",
    lastName: "Ayo",
    admissionNumber: "EDU-001",
    class: { _id: "class-1", name: "JSS 1", section: "A" },
  };
  const groups = buildHistoricalClassGroups({
    classes: [{ _id: "class-1", name: "JSS 1", section: "A" }],
    currentStudents: [student],
    promotions: [{
      fromClass: { _id: "class-1", name: "JSS 1", section: "A" },
      fromClassName: "JSS 1 A",
      student,
    }],
  });

  assert.equal(groups.length, 1);
  assert.equal(groups[0].students.length, 1);
});

test("historical roster keeps students without a class in an unassigned group", () => {
  const groups = buildHistoricalClassGroups({
    currentStudents: [{
      _id: "student-2",
      firstName: "Bola",
      lastName: "Bello",
      admissionNumber: "EDU-002",
      class: null,
    }],
  });

  assert.equal(groups.length, 1);
  assert.equal(groups[0].name, "Unassigned");
});
