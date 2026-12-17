const test = require("node:test");
const assert = require("node:assert/strict");
const {
  getResultsReviewStatus,
  canOpenExamination,
  canPublishExamination,
  getSessionClosureBlockers,
} = require("../utils/senateWorkflow");

test("an examination cannot open for teachers before Senate approval", () => {
  assert.equal(canOpenExamination({ status: "draft", senateExamStatus: "not_submitted" }), false);
  assert.equal(canOpenExamination({ status: "draft", senateExamStatus: "pending" }), false);
  assert.equal(canOpenExamination({ status: "draft", senateExamStatus: "approved" }), true);
});

test("all subject results must be approved before the examination result status is approved", () => {
  assert.equal(getResultsReviewStatus([]), "not_submitted");
  assert.equal(getResultsReviewStatus([{ senateResultsStatus: "pending" }]), "pending");
  assert.equal(getResultsReviewStatus([
    { senateResultsStatus: "approved" },
    { senateResultsStatus: "pending" },
  ]), "pending");
  assert.equal(getResultsReviewStatus([
    { senateResultsStatus: "approved" },
    { senateResultsStatus: "rejected" },
  ]), "rejected");
  assert.equal(getResultsReviewStatus([
    { senateResultsStatus: "pending" },
    { senateResultsStatus: "rejected" },
  ]), "pending");
  assert.equal(getResultsReviewStatus([
    { senateResultsStatus: "approved" },
    { senateResultsStatus: "approved" },
  ]), "approved");
});

test("results cannot publish until the exam and every subject have Senate approval", () => {
  const exam = {
    status: "closed",
    senateExamStatus: "approved",
    senateResultsStatus: "approved",
  };
  const subjects = [
    { senateResultsStatus: "approved" },
    { senateResultsStatus: "approved" },
  ];
  assert.equal(canPublishExamination({ exam, subjects, progressComplete: true }), true);
  assert.equal(canPublishExamination({
    exam: { ...exam, senateExamStatus: "pending" }, subjects, progressComplete: true,
  }), false);
  assert.equal(canPublishExamination({
    exam, subjects: [...subjects, { senateResultsStatus: "pending" }], progressComplete: true,
  }), false);
  assert.equal(canPublishExamination({ exam, subjects, progressComplete: false }), false);
});

test("session closure requires completed terms and published, approved examinations", () => {
  assert.deepEqual(getSessionClosureBlockers({
    terms: [{ name: "First Term", status: "completed" }],
    examinations: [{
      name: "First Term Examination",
      status: "published",
      senateExamStatus: "approved",
      senateResultsStatus: "approved",
    }],
  }), []);

  assert.ok(getSessionClosureBlockers({
    terms: [{ name: "Third Term", status: "active" }],
    examinations: [{ name: "Mock", status: "open" }],
  }).length >= 2);
});

test("previously published legacy exams remain valid for session closure", () => {
  assert.deepEqual(getSessionClosureBlockers({
    terms: [{ name: "First Term", status: "completed" }],
    examinations: [{ name: "Legacy exam", status: "published" }],
  }), []);
});
