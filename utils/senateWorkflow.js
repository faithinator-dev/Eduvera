const REVIEW_STATUSES = ["not_submitted", "pending", "approved", "rejected"];

const getResultsReviewStatus = (subjects = []) => {
  if (!subjects.length) return "not_submitted";
  const statuses = subjects.map((item) => item.senateResultsStatus || "not_submitted");
  if (statuses.every((status) => status === "approved")) return "approved";
  if (statuses.includes("pending")) return "pending";
  if (statuses.includes("rejected")) return "rejected";
  if (statuses.includes("approved")) return "pending";
  return "not_submitted";
};

const canOpenExamination = (exam) =>
  Boolean(exam && exam.senateExamStatus === "approved");

const canPublishExamination = ({ exam, subjects = [], progressComplete = false }) =>
  Boolean(
    exam &&
    exam.status === "closed" &&
    exam.senateExamStatus === "approved" &&
    exam.senateResultsStatus === "approved" &&
    subjects.length > 0 &&
    subjects.every((item) => item.senateResultsStatus === "approved") &&
    progressComplete,
  );

const getSessionClosureBlockers = ({ terms = [], examinations = [] } = {}) => {
  const blockers = [];
  if (!terms.length) blockers.push("Create at least one academic term before closing this session.");

  for (const term of terms) {
    if (term.status !== "completed") {
      blockers.push((term.name || "An academic term") + " is not marked completed.");
    }
  }

  for (const exam of examinations) {
    const label = exam.name || "An examination";
    if (exam.status !== "published") {
      blockers.push(label + " must be closed, Senate-approved and published before the session can close.");
      continue;
    }

    // Legacy published records created before the Senate workflow are grandfathered.
    const isLegacy = exam.senateExamStatus === undefined &&
      exam.senateResultsStatus === undefined;
    if (!isLegacy && (
      exam.senateExamStatus !== "approved" ||
      exam.senateResultsStatus !== "approved"
    )) {
      blockers.push(label + " is missing Senate approval for its examination or results.");
    }
  }

  return blockers;
};

const isValidReviewStatus = (value) => REVIEW_STATUSES.includes(value);

module.exports = {
  REVIEW_STATUSES,
  getResultsReviewStatus,
  canOpenExamination,
  canPublishExamination,
  getSessionClosureBlockers,
  isValidReviewStatus,
};
