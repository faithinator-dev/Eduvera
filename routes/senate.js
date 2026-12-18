const express = require("express");
const mongoose = require("mongoose");

const School = require("../models/School");
const AcademicSession = require("../models/AcademicSession");
const AcademicTerm = require("../models/AcademicTerm");
const Examination = require("../models/Examination");
const ExaminationSubject = require("../models/ExaminationSubject");
const Student = require("../models/Student");
const AssessmentResult = require("../models/AssessmentResult");
const SenateDecision = require("../models/SenateDecision");
const Notification = require("../models/Notification");
const User = require("../models/User");

const { protect, requireRole } = require("../middleware/auth");
const {
  getResultsReviewStatus,
  getSessionClosureBlockers,
} = require("../utils/senateWorkflow");

const router = express.Router();
const clean = (value) => String(value ?? "").trim();
const validId = (value) => mongoose.isValidObjectId(value);
const fail = (res, message, status = 400) => res.status(status).send(message);

const loadSchool = async (req, res, next) => {
  try {
    if (!req.user?.school) return fail(res, "Your account is not linked to a school.", 401);
    req.school = await School.findById(req.user.school);
    if (!req.school) return fail(res, "School not found.", 404);
    return next();
  } catch (error) {
    console.error("SENATE SCHOOL LOAD ERROR:", error?.name || "Error");
    return fail(res, "Unable to load school information.", 500);
  }
};

const recordDecision = async (req, values) => SenateDecision.create({
  school: req.user.school,
  actor: req.user._id,
  ...values,
});

const sendInAppNotifications = async (req, recipientIds, {
  roles,
  title,
  body,
  link,
}) => {
  const uniqueIds = [...new Set(
    recipientIds.filter(Boolean).map((id) => id.toString()),
  )];
  if (!uniqueIds.length) return;

  try {
    const recipients = await User.find({
      _id: { $in: uniqueIds },
      school: req.user.school,
      role: { $in: roles },
      isActive: true,
    }).select("_id").lean();

    if (!recipients.length) return;
    await Notification.insertMany(
      recipients.map((recipient) => ({
        school: req.user.school,
        recipient: recipient._id,
        sender: req.user._id,
        type: "system",
        title,
        body,
        link,
      })),
      { ordered: false },
    );
  } catch (error) {
    // Notification delivery is non-critical; a failed alert must not undo a recorded Senate decision.
    console.error("SENATE NOTIFICATION ERROR:", error?.name || "Error");
  }
};

const getSubjectCompleteness = async (schoolId, exam, examSubject) => {
  const students = await Student.find({
    school: schoolId,
    class: exam.class,
    status: "active",
  }).select("_id").lean();

  if (!students.length) {
    return { complete: false, entered: 0, expected: 0, missing: 0 };
  }

  const activeIds = new Set(students.map((student) => student._id.toString()));
  const resultIds = await AssessmentResult.distinct("student", {
    school: schoolId,
    examination: exam._id,
    examinationSubject: examSubject._id,
  });
  const entered = new Set(
    resultIds.map((id) => id.toString()).filter((id) => activeIds.has(id)),
  ).size;

  return {
    complete: entered === students.length,
    entered,
    expected: students.length,
    missing: Math.max(students.length - entered, 0),
  };
};

const syncExamResultsStatus = async (schoolId, exam) => {
  const subjects = await ExaminationSubject.find({
    school: schoolId,
    examination: exam._id,
  }).select("senateResultsStatus").lean();
  exam.senateResultsStatus = getResultsReviewStatus(subjects);
  await exam.save();
  return exam.senateResultsStatus;
};

router.get(
  "/admin/senate",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const [examSubmissions, pendingSubjects, activeSessions, decisions] = await Promise.all([
        Examination.find({
          school: req.user.school,
          senateExamStatus: "pending",
        })
          .populate("class", "name section")
          .populate("createdBy", "firstName lastName")
          .populate("senateExamSubmittedBy", "firstName lastName")
          .sort({ senateExamSubmittedAt: 1 })
          .lean(),

        ExaminationSubject.find({
          school: req.user.school,
          senateResultsStatus: "pending",
        })
          .populate({
            path: "examination",
            match: { school: req.user.school },
            select: "name academicSession term status class",
            populate: { path: "class", select: "name section" },
          })
          .populate("subject", "name code")
          .populate("teacher", "firstName lastName")
          .sort({ senateResultsSubmittedAt: 1 })
          .lean(),

        AcademicSession.find({
          school: req.user.school,
          status: "active",
        }).sort({ startDate: 1 }).lean(),

        SenateDecision.find({ school: req.user.school })
          .populate("actor", "firstName lastName")
          .sort({ createdAt: -1 })
          .limit(30)
          .lean(),
      ]);

      const pendingResults = [];
      for (const item of pendingSubjects) {
        if (!item.examination) continue;
        const progress = await getSubjectCompleteness(
          req.user.school,
          item.examination,
          item,
        );
        pendingResults.push({ ...item, progress });
      }

      const sessionRows = [];
      for (const session of activeSessions) {
        const [terms, examinations] = await Promise.all([
          AcademicTerm.find({
            school: req.user.school,
            session: session._id,
          }).sort({ startDate: 1 }).lean(),
          Examination.find({
            school: req.user.school,
            academicSession: session.name,
          })
            .select("name term status senateExamStatus senateResultsStatus")
            .sort({ term: 1, name: 1 })
            .lean(),
        ]);
        const blockers = getSessionClosureBlockers({ terms, examinations });
        sessionRows.push({
          ...session,
          terms,
          examinations,
          blockers,
          canClose: blockers.length === 0,
        });
      }

      const resultGroupMap = new Map();
      for (const item of pendingResults) {
        const examId = item.examination._id.toString();
        if (!resultGroupMap.has(examId)) {
          const allSubjects = await ExaminationSubject.find({
            school: req.user.school,
            examination: item.examination._id,
          }).select("senateResultsStatus").lean();
          resultGroupMap.set(examId, {
            exam: item.examination,
            subjects: [],
            canBulkApprove: allSubjects.length > 0 &&
              allSubjects.every((subject) => ["pending", "approved"].includes(subject.senateResultsStatus)),
          });
        }
        resultGroupMap.get(examId).subjects.push(item);
      }
      const resultGroups = [...resultGroupMap.values()];

      const counts = {
        pendingExams: examSubmissions.length,
        pendingResults: pendingResults.length,
        activeSessions: sessionRows.length,
        recentDecisions: decisions.length,
      };

      return res.render("admin/senate/index", {
        title: "Senate & Academic Board — Eduvera",
        user: req.user,
        school: req.school,
        examSubmissions,
        pendingResults,
        resultGroups,
        sessionRows,
        decisions,
        counts,
        notice: clean(req.query.notice),
      });
    } catch (error) {
      console.error("SENATE DASHBOARD ERROR:", error?.name || "Error");
      return fail(res, "Unable to load the Senate workspace.", 500);
    }
  },
);

router.post(
  "/admin/senate/examinations/:id/submit",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      if (!validId(req.params.id)) return fail(res, "Invalid examination.", 400);
      const exam = await Examination.findOne({
        _id: req.params.id,
        school: req.user.school,
      });
      if (!exam) return fail(res, "Examination not found.", 404);
      if (!["draft", "closed"].includes(exam.status)) {
        return fail(res, "A new examination must be in draft, or a legacy examination must be closed, before Senate review.", 409);
      }
      if (["pending", "approved"].includes(exam.senateExamStatus)) {
        return fail(res, "This examination has already been submitted or approved.", 409);
      }

      const subjectCount = await ExaminationSubject.countDocuments({
        school: req.user.school,
        examination: exam._id,
      });
      if (!subjectCount) {
        return fail(res, "Add at least one subject and teacher allocation before submitting the examination.", 409);
      }

      exam.senateExamStatus = "pending";
      exam.senateExamSubmittedAt = new Date();
      exam.senateExamSubmittedBy = req.user._id;
      exam.senateExamReviewedAt = null;
      exam.senateExamReviewedBy = null;
      exam.senateExamReviewNote = "";
      await exam.save();

      await recordDecision(req, {
        action: "exam_submitted",
        targetType: "examination",
        targetId: exam._id,
        sessionName: exam.academicSession,
        note: clean(req.body.note),
        metadata: { examinationName: exam.name, term: exam.term },
      });

      return res.redirect("/admin/senate?notice=" + encodeURIComponent("Examination sent to Senate for review."));
    } catch (error) {
      console.error("SENATE EXAM SUBMISSION ERROR:", error?.name || "Error");
      return fail(res, "Unable to submit this examination for review.", 500);
    }
  },
);

router.post(
  "/admin/senate/examinations/:id/decision",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      if (!validId(req.params.id)) return fail(res, "Invalid examination.", 400);
      const exam = await Examination.findOne({
        _id: req.params.id,
        school: req.user.school,
      });
      if (!exam) return fail(res, "Examination not found.", 404);
      if (exam.senateExamStatus !== "pending") {
        return fail(res, "This examination is not waiting for Senate review.", 409);
      }

      const action = clean(req.body.action);
      const note = clean(req.body.note).slice(0, 1000);
      if (!["approve", "reject"].includes(action)) {
        return fail(res, "Choose approve or reject.");
      }
      if (action === "reject" && note.length < 5) {
        return fail(res, "Provide a reason of at least five characters when returning an examination.");
      }

      if (action === "approve") {
        const subjectCount = await ExaminationSubject.countDocuments({
          school: req.user.school,
          examination: exam._id,
        });
        if (!subjectCount) return fail(res, "An examination must have subject allocations before approval.", 409);
        exam.senateExamStatus = "approved";
      } else {
        exam.senateExamStatus = "rejected";
      }
      exam.senateExamReviewedAt = new Date();
      exam.senateExamReviewedBy = req.user._id;
      exam.senateExamReviewNote = note;
      await exam.save();

      const assignedTeacherIds = await ExaminationSubject.distinct("teacher", {
        school: req.user.school,
        examination: exam._id,
      });
      await sendInAppNotifications(req, assignedTeacherIds, {
        roles: ["teacher"],
        title: action === "approve"
          ? "Examination approved by Senate"
          : "Examination returned by Senate",
        body: action === "approve"
          ? exam.name + " has been approved. Your school administrator can now open mark entry."
          : exam.name + " was returned for changes. Review the examination with your school administrator. " + note,
        link: "/teacher/examinations",
      });

      await recordDecision(req, {
        action: action === "approve" ? "exam_approved" : "exam_rejected",
        targetType: "examination",
        targetId: exam._id,
        sessionName: exam.academicSession,
        note,
        metadata: { examinationName: exam.name, term: exam.term },
      });

      return res.redirect("/admin/senate?notice=" + encodeURIComponent(
        action === "approve" ? "Examination approved. The administrator can now open mark entry." : "Examination returned for changes.",
      ));
    } catch (error) {
      console.error("SENATE EXAM DECISION ERROR:", error?.name || "Error");
      return fail(res, "Unable to record the Senate decision.", 500);
    }
  },
);

router.post(
  "/teacher/examinations/:id/subjects/:examSubjectId/submit-results",
  protect,
  requireRole("teacher"),
  loadSchool,
  async (req, res) => {
    try {
      if (!validId(req.params.id) || !validId(req.params.examSubjectId)) {
        return fail(res, "Invalid examination or subject.", 400);
      }
      const exam = await Examination.findOne({
        _id: req.params.id,
        school: req.user.school,
      });
      const examSubject = await ExaminationSubject.findOne({
        _id: req.params.examSubjectId,
        examination: req.params.id,
        school: req.user.school,
        teacher: req.user._id,
      }).populate("subject", "name");
      if (!exam || !examSubject) return fail(res, "This subject is not assigned to your account.", 404);
      if (exam.status !== "closed") {
        return fail(res, "The administrator must close mark entry before results can be submitted to Senate.", 409);
      }
      if (exam.senateExamStatus !== "approved") {
        return fail(res, "Senate must approve the examination setup before subject results can be submitted.", 409);
      }
      if (["pending", "approved"].includes(examSubject.senateResultsStatus)) {
        return fail(res, "These results have already been submitted or approved.", 409);
      }

      const progress = await getSubjectCompleteness(req.user.school, exam, examSubject);
      if (!progress.complete) {
        return fail(res, "Results are incomplete. " + progress.missing + " active student result(s) are missing.", 409);
      }

      examSubject.senateResultsStatus = "pending";
      examSubject.senateResultsSubmittedAt = new Date();
      examSubject.senateResultsSubmittedBy = req.user._id;
      examSubject.senateResultsReviewedAt = null;
      examSubject.senateResultsReviewedBy = null;
      examSubject.senateResultsReviewNote = "";
      await examSubject.save();

      await syncExamResultsStatus(req.user.school, exam);
      const adminIds = await User.distinct("_id", {
        school: req.user.school,
        role: "school_admin",
        isActive: true,
      });
      await sendInAppNotifications(req, adminIds, {
        roles: ["school_admin"],
        title: "Teacher results awaiting Senate review",
        body: exam.name + " — a teacher submitted " + progress.entered +
          " student result(s) for " + (examSubject.subject?.name || "a subject") + ".",
        link: "/admin/senate",
      });

      await recordDecision(req, {
        action: "results_submitted",
        targetType: "examination_subject",
        targetId: examSubject._id,
        sessionName: exam.academicSession,
        note: clean(req.body.note),
        metadata: {
          examinationId: exam._id,
          examinationName: exam.name,
          subjectId: examSubject.subject?._id || examSubject.subject,
          subjectName: examSubject.subject?.name || "",
          entered: progress.entered,
          expected: progress.expected,
        },
      });

      return res.redirect(
        "/teacher/examinations/" + exam._id +
        "/subjects/" + examSubject._id + "/marks?submitted=1",
      );
    } catch (error) {
      console.error("TEACHER RESULTS SUBMISSION ERROR:", error?.name || "Error");
      return fail(res, "Unable to submit these results to Senate.", 500);
    }
  },
);

router.post(
  "/admin/senate/results/:examSubjectId/decision",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      if (!validId(req.params.examSubjectId)) return fail(res, "Invalid subject submission.", 400);
      const examSubject = await ExaminationSubject.findOne({
        _id: req.params.examSubjectId,
        school: req.user.school,
      }).populate("subject", "name");
      if (!examSubject) return fail(res, "Subject submission not found.", 404);
      const exam = await Examination.findOne({
        _id: examSubject.examination,
        school: req.user.school,
      });
      if (!exam) return fail(res, "Examination not found.", 404);
      if (exam.status !== "closed") return fail(res, "Mark entry must remain closed during Senate results review.", 409);
      if (exam.senateExamStatus !== "approved") return fail(res, "The examination itself has not received Senate approval.", 409);
      if (examSubject.senateResultsStatus !== "pending") {
        return fail(res, "This result submission is not waiting for Senate review.", 409);
      }

      const action = clean(req.body.action);
      const note = clean(req.body.note).slice(0, 1000);
      if (!["approve", "reject"].includes(action)) return fail(res, "Choose approve or reject.");
      if (action === "reject" && note.length < 5) {
        return fail(res, "Provide a reason of at least five characters when returning results.");
      }

      const progress = await getSubjectCompleteness(req.user.school, exam, examSubject);
      if (!progress.complete) {
        return fail(res, "The result submission is incomplete. " + progress.missing + " active student result(s) are missing.", 409);
      }

      examSubject.senateResultsStatus = action === "approve" ? "approved" : "rejected";
      examSubject.senateResultsReviewedAt = new Date();
      examSubject.senateResultsReviewedBy = req.user._id;
      examSubject.senateResultsReviewNote = note;
      await examSubject.save();
      await syncExamResultsStatus(req.user.school, exam);

      await sendInAppNotifications(req, [examSubject.teacher], {
        roles: ["teacher"],
        title: action === "approve"
          ? "Subject results approved by Senate"
          : "Subject results returned by Senate",
        body: action === "approve"
          ? (examSubject.subject?.name || "Your subject") + " results for " + exam.name +
            " have been approved. Students will see them after the examination is published."
          : (examSubject.subject?.name || "Your subject") + " results for " + exam.name +
            " were returned. " + note + " Contact your administrator to reopen mark entry.",
        link: "/teacher/examinations/" + exam._id +
          "/subjects/" + examSubject._id + "/marks",
      });

      await recordDecision(req, {
        action: action === "approve" ? "results_approved" : "results_rejected",
        targetType: "examination_subject",
        targetId: examSubject._id,
        sessionName: exam.academicSession,
        note,
        metadata: {
          examinationId: exam._id,
          examinationName: exam.name,
          subjectName: examSubject.subject?.name || "",
          entered: progress.entered,
          expected: progress.expected,
        },
      });

      return res.redirect("/admin/senate?notice=" + encodeURIComponent(
        action === "approve" ? "Subject results approved." : "Subject results returned to the teacher. Reopen mark entry to allow corrections.",
      ));
    } catch (error) {
      console.error("SENATE RESULTS DECISION ERROR:", error?.name || "Error");
      return fail(res, "Unable to record the Senate results decision.", 500);
    }
  },
);

router.post(
  "/admin/senate/examinations/:id/results/approve-all",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      if (!validId(req.params.id)) return fail(res, "Invalid examination.", 400);
      const exam = await Examination.findOne({
        _id: req.params.id,
        school: req.user.school,
      });
      if (!exam) return fail(res, "Examination not found.", 404);
      if (exam.status !== "closed") return fail(res, "Close mark entry before approving results.", 409);
      if (exam.senateExamStatus !== "approved") return fail(res, "The examination itself has not received Senate approval.", 409);

      const subjects = await ExaminationSubject.find({
        school: req.user.school,
        examination: exam._id,
      });
      if (!subjects.length) return fail(res, "This examination has no subject allocations.", 409);
      if (subjects.some((item) => !["pending", "approved"].includes(item.senateResultsStatus))) {
        return fail(res, "Every allocated subject must be submitted and awaiting review or already approved before bulk approval.", 409);
      }

      for (const item of subjects) {
        const progress = await getSubjectCompleteness(req.user.school, exam, item);
        if (!progress.complete) {
          return fail(res, "A subject is incomplete. " + progress.missing + " active student result(s) are missing.", 409);
        }
      }

      const now = new Date();
      for (const item of subjects) {
        if (item.senateResultsStatus === "approved") continue;
        item.senateResultsStatus = "approved";
        item.senateResultsReviewedAt = now;
        item.senateResultsReviewedBy = req.user._id;
        item.senateResultsReviewNote = clean(req.body.note).slice(0, 1000);
        await item.save();
        await recordDecision(req, {
          action: "results_bulk_approved",
          targetType: "examination_subject",
          targetId: item._id,
          sessionName: exam.academicSession,
          note: item.senateResultsReviewNote,
          metadata: { examinationId: exam._id, examinationName: exam.name, subjectId: item.subject },
        });
      }

      exam.senateResultsStatus = "approved";
      exam.senateResultsReviewedAt = now;
      exam.senateResultsReviewedBy = req.user._id;
      exam.senateResultsReviewNote = clean(req.body.note).slice(0, 1000);
      await exam.save();

      const teacherIds = subjects.map((item) => item.teacher);
      await sendInAppNotifications(req, teacherIds, {
        roles: ["teacher"],
        title: "Examination subject results approved",
        body: "All submitted subject results for " + exam.name +
          " have been approved. Students will see them after the examination is published.",
        link: "/teacher/examinations",
      });

      return res.redirect("/admin/senate?notice=" + encodeURIComponent("All submitted subject results for " + exam.name + " have been approved."));
    } catch (error) {
      console.error("SENATE BULK RESULTS APPROVAL ERROR:", error?.name || "Error");
      return fail(res, "Unable to approve all submitted results.", 500);
    }
  },
);

router.post(
  "/admin/senate/terms/:id/close",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      if (!validId(req.params.id)) return fail(res, "Invalid academic term.", 400);
      const term = await AcademicTerm.findOne({
        _id: req.params.id,
        school: req.user.school,
      });
      if (!term) return fail(res, "Academic term not found.", 404);
      if (term.status === "completed") return fail(res, "This term is already completed.", 409);
      const note = clean(req.body.note).slice(0, 1000);
      if (note.length < 5) {
        return fail(res, "A Senate resolution of at least five characters is required to complete a term.");
      }

      const parentSession = await AcademicSession.findOne({
        _id: term.session,
        school: req.user.school,
      }).select("name");
      if (!parentSession) return fail(res, "The academic session for this term could not be found.", 404);

      const termExaminations = await Examination.find({
        school: req.user.school,
        academicSession: parentSession.name,
        term: term.name,
      }).select("name status senateExamStatus senateResultsStatus").lean();

      const incompleteExaminations = termExaminations.filter((exam) => {
        const legacyPublished = exam.status === "published" &&
          exam.senateExamStatus === undefined &&
          exam.senateResultsStatus === undefined;
        return !legacyPublished && (
          exam.status !== "published" ||
          exam.senateExamStatus !== "approved" ||
          exam.senateResultsStatus !== "approved"
        );
      });
      if (incompleteExaminations.length) {
        return fail(
          res,
          "This term cannot be completed until its examinations are published with Senate approval. First incomplete examination: " + incompleteExaminations[0].name,
          409,
        );
      }

      term.status = "completed";
      term.completedAt = new Date();
      term.completedBy = req.user._id;
      term.completionNote = note;
      await term.save();

      await recordDecision(req, {
        action: "term_closed",
        targetType: "academic_term",
        targetId: term._id,
        sessionName: parentSession?.name || "",
        note,
        metadata: { term: term.name },
      });

      return res.redirect("/admin/senate?notice=" + encodeURIComponent(term.name + " marked completed."));
    } catch (error) {
      console.error("SENATE TERM CLOSE ERROR:", error?.name || "Error");
      return fail(res, "Unable to complete this academic term.", 500);
    }
  },
);

router.post(
  "/admin/senate/sessions/:id/close",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      if (!validId(req.params.id)) return fail(res, "Invalid academic session.", 400);
      const session = await AcademicSession.findOne({
        _id: req.params.id,
        school: req.user.school,
      });
      if (!session) return fail(res, "Academic session not found.", 404);
      if (session.status !== "active") return fail(res, "Only the active academic session can be closed by Senate.", 409);

      const [terms, examinations] = await Promise.all([
        AcademicTerm.find({
          school: req.user.school,
          session: session._id,
        }).lean(),
        Examination.find({
          school: req.user.school,
          academicSession: session.name,
        })
          .select("name status senateExamStatus senateResultsStatus")
          .lean(),
      ]);
      const blockers = getSessionClosureBlockers({ terms, examinations });
      if (blockers.length) {
        return res.redirect("/admin/senate?notice=" + encodeURIComponent(
          "Session cannot close yet. Review the closure checklist and resolve: " + blockers.join(" "),
        ));
      }

      const note = clean(req.body.note).slice(0, 1000);
      if (note.length < 5) return fail(res, "Add a brief Senate closure resolution of at least five characters.");

      session.status = "completed";
      session.completedAt = new Date();
      session.completedBy = req.user._id;
      session.closureNote = note;
      await session.save();

      // Clear the school's current-session pointer so new records cannot
      // accidentally default to a session that has been formally closed.
      req.school.academicSession = null;
      await req.school.save();

      await recordDecision(req, {
        action: "session_closed",
        targetType: "academic_session",
        targetId: session._id,
        sessionName: session.name,
        note,
        metadata: { termCount: terms.length, examinationCount: examinations.length },
      });

      return res.redirect("/admin/senate?notice=" + encodeURIComponent(session.name + " has been formally closed."));
    } catch (error) {
      console.error("SENATE SESSION CLOSE ERROR:", error?.name || "Error");
      return fail(res, "Unable to close this academic session.", 500);
    }
  },
);

module.exports = router;
