const test = require("node:test");
const assert = require("node:assert/strict");
const {
  studentVisibleSenateFilter,
  isStudentReleasedExamination,
} = require("../utils/senateVisibility");

test("student release requires a published exam and both explicit Senate approvals", () => {
  assert.equal(isStudentReleasedExamination({
    status: "published",
    senateExamStatus: "approved",
    senateResultsStatus: "approved",
  }), true);

  assert.equal(isStudentReleasedExamination({
    status: "published",
    senateExamStatus: "approved",
    senateResultsStatus: "pending",
  }), false);

  assert.equal(isStudentReleasedExamination({
    status: "published",
    senateExamStatus: "pending",
    senateResultsStatus: "approved",
  }), false);

  assert.equal(isStudentReleasedExamination({
    status: "closed",
    senateExamStatus: "approved",
    senateResultsStatus: "approved",
  }), false);
});

test("already-published legacy exams remain visible only when both Senate fields are absent", () => {
  assert.equal(isStudentReleasedExamination({
    status: "published",
  }), true);

  assert.equal(isStudentReleasedExamination({
    status: "published",
    senateExamStatus: "approved",
  }), false);

  assert.equal(isStudentReleasedExamination({
    status: "published",
    senateResultsStatus: "approved",
  }), false);

  assert.equal(isStudentReleasedExamination({
    status: "published",
    senateExamStatus: "not_submitted",
    senateResultsStatus: "not_submitted",
  }), false);
});

test("MongoDB release filter requires both approvals or both missing legacy fields", () => {
  const filter = studentVisibleSenateFilter();
  assert.deepEqual(filter, {
    $or: [
      {
        senateExamStatus: "approved",
        senateResultsStatus: "approved",
      },
      {
        senateExamStatus: { $exists: false },
        senateResultsStatus: { $exists: false },
      },
    ],
  });
});
