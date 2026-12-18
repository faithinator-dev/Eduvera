const studentVisibleSenateFilter = () => ({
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

const isStudentReleasedExamination = (exam) => {
  if (!exam || exam.status !== "published") return false;

  const bothApproved =
    exam.senateExamStatus === "approved" &&
    exam.senateResultsStatus === "approved";
  const legacyWithoutSenateFields =
    exam.senateExamStatus == null &&
    exam.senateResultsStatus == null;

  return bothApproved || legacyWithoutSenateFields;
};

module.exports = {
  studentVisibleSenateFilter,
  isStudentReleasedExamination,
};
