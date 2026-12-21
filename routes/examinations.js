const express = require("express");
const mongoose = require("mongoose");

const School = require("../models/School");
const Student = require("../models/Student");
const ClassModel = require("../models/Class");
const ClassSubject = require("../models/ClassSubject");
const Examination = require("../models/Examination");
const ExaminationSubject = require("../models/ExaminationSubject");
const AssessmentResult = require("../models/AssessmentResult");
const SenateDecision = require("../models/SenateDecision");

const { protect, requireRole } = require("../middleware/auth");

const router = express.Router();

const TERMS = ["First Term", "Second Term", "Third Term"];
const TYPES = ["continuous_assessment", "midterm", "terminal", "mock", "other"];
const DEFAULT_GRADES = [
  { grade: "A", minScore: 70, remark: "Excellent" },
  { grade: "B", minScore: 60, remark: "Very good" },
  { grade: "C", minScore: 50, remark: "Good" },
  { grade: "D", minScore: 45, remark: "Pass" },
  { grade: "E", minScore: 40, remark: "Fair" },
  { grade: "F", minScore: 0, remark: "Needs improvement" },
];

const clean = (value) => String(value || "").trim();
const idIsValid = (value) => mongoose.isValidObjectId(value);
const classLabel = (item) =>
  item ? item.name + (item.section ? " " + item.section : "") : "Class unavailable";

const loadSchool = async (req, res, next) => {
  try {
    if (!req.user?.school) return res.status(401).send("School information is missing.");
    const school = await School.findById(req.user.school);
    if (!school) return res.status(404).send("School not found.");
    req.school = school;
    return next();
  } catch (error) {
    console.error("EXAMINATION LOAD SCHOOL ERROR:", error);
    return res.status(500).send("Unable to load school information.");
  }
};

const getGradeScale = (school) => {
  const configured = school.academicSettings?.gradingScale;
  if (!Array.isArray(configured) || !configured.length) return DEFAULT_GRADES;
  return [...configured].sort((a, b) => b.minScore - a.minScore);
};

const gradeFor = (school, percentage, scaleSnapshot = null) => {
  const scale = Array.isArray(scaleSnapshot) && scaleSnapshot.length
    ? [...scaleSnapshot].sort((a, b) => b.minScore - a.minScore)
    : getGradeScale(school);
  const grade = scale.find((item) => percentage >= item.minScore);
  return grade || { grade: "F", remark: "Needs improvement" };
};

const examTypeLabel = (value) => ({
  continuous_assessment: "Continuous Assessment",
  midterm: "Midterm",
  terminal: "Terminal Examination",
  mock: "Mock Examination",
  other: "Other",
}[value] || value);

const getExam = async (schoolId, examId) => {
  if (!idIsValid(examId)) return null;
  return Examination.findOne({ _id: examId, school: schoolId })
    .populate("class", "name section code academicSession status")
    .populate("createdBy", "firstName lastName")
    .lean();
};

const getTeacherExamSubject = async (schoolId, examId, examSubjectId, teacherId) => {
  if (!idIsValid(examSubjectId)) return null;
  return ExaminationSubject.findOne({
    _id: examSubjectId,
    examination: examId,
    school: schoolId,
    teacher: teacherId,
  })
    .populate("subject", "name code")
    .populate("teacher", "firstName lastName")
    .lean();
};

const getExamSubject = async (schoolId, examId, examSubjectId) => {
  if (!idIsValid(examSubjectId)) return null;
  return ExaminationSubject.findOne({
    _id: examSubjectId,
    examination: examId,
    school: schoolId,
  })
    .populate("subject", "name code")
    .populate("teacher", "firstName lastName isActive")
    .lean();
};

const examProgress = async (exam, examSubjects) => {
  const activeStudentDocs = await Student.find({
    school: exam.school,
    class: exam.class._id,
    status: "active",
  }).select("_id").lean();

  const activeStudents = activeStudentDocs.length;
  const activeStudentIds = new Set(
    activeStudentDocs.map((student) => student._id.toString()),
  );

  const rows = await Promise.all(examSubjects.map(async (item) => {
    const resultStudentIds = await AssessmentResult.distinct("student", {
      school: exam.school,
      examination: exam._id,
      examinationSubject: item._id,
    });
    const entered = new Set(
      resultStudentIds
        .map((studentId) => studentId.toString())
        .filter((studentId) => activeStudentIds.has(studentId)),
    ).size;

    return {
      ...item,
      entered,
      totalStudents: activeStudents,
      missing: Math.max(activeStudents - entered, 0),
      complete: activeStudents > 0 && entered === activeStudents,
    };
  }));

  return {
    rows,
    activeStudents,
    complete: rows.length > 0 && activeStudents > 0 && rows.every((item) => item.complete),
    entered: rows.reduce((sum, item) => sum + item.entered, 0),
    expected: rows.length * activeStudents,
  };
};

const renderMarkSheet = async (req, res, exam, examSubject, options = {}) => {
  const [students, results] = await Promise.all([
    Student.find({
      school: req.user.school,
      class: exam.class._id,
      status: "active",
    })
      .select("firstName middleName lastName admissionNumber")
      .sort({ firstName: 1, lastName: 1 })
      .lean(),
    AssessmentResult.find({
      school: req.user.school,
      examination: exam._id,
      examinationSubject: examSubject._id,
    })
      .populate("updatedBy", "firstName lastName")
      .lean(),
  ]);

  const resultMap = Object.fromEntries(
    results.map((item) => [item.student.toString(), item]),
  );

  const isTeacher = req.user.role === "teacher";
  const hasCompleteMarks = students.length > 0 &&
    students.every((student) => Boolean(resultMap[student._id.toString()]));
  const canSubmitResults = isTeacher &&
    exam.status === "closed" &&
    exam.senateExamStatus === "approved" &&
    hasCompleteMarks &&
    ["not_submitted", "rejected"].includes(examSubject.senateResultsStatus || "not_submitted");
  const view = isTeacher
    ? "teacher/examinations/marks"
    : "admin/examinations/marks";

  return res.status(options.status || 200).render(view, {
    title: "Enter Results — Eduvera",
    user: req.user,
    school: req.school,
    exam,
    examSubject,
    students,
    results,
    resultMap,
    canEdit: exam.status === "open" &&
      (
        req.user.role === "school_admin" ||
        req.user.role === "school_super_admin" ||
        (req.user.role === "teacher" &&
          examSubject.teacher &&
          String(examSubject.teacher._id || examSubject.teacher) === req.user._id.toString())
      ) &&
      !["pending", "approved"].includes(examSubject.senateResultsStatus || "not_submitted"),
    canSubmitResults,
    hasCompleteMarks,
    submitted: options.submitted === true,
    error: options.error || null,
    correctionReason: options.correctionReason || "",
    submittedScores: options.submittedScores || {},
    saved: options.saved === true,
  });
};

const getScorePayload = (value) => {
  const caRaw = clean(value?.ca);
  const examRaw = clean(value?.exam);
  if (!caRaw && !examRaw) return { blank: true };
  if (!caRaw || !examRaw) return { error: "Enter both CA and examination marks, or leave both blank." };

  const ca = Number(caRaw);
  const exam = Number(examRaw);
  if (!Number.isFinite(ca) || !Number.isFinite(exam)) {
    return { error: "Marks must be valid numbers." };
  }
  return { ca, exam };
};

const canManageExamSubject = (req, examSubject) =>
  req.user.role === "school_admin" ||
  req.user.role === "school_super_admin" ||
  (req.user.role === "teacher" &&
    examSubject.teacher &&
    String(examSubject.teacher._id || examSubject.teacher) === req.user._id.toString());

const buildReportRows = async (school, exam) => {
  const [examSubjects, students, results] = await Promise.all([
    ExaminationSubject.find({
      school: school._id,
      examination: exam._id,
    })
      .populate("subject", "name code")
      .populate("teacher", "firstName lastName")
      .sort({ createdAt: 1 })
      .lean(),
    Student.find({
      school: school._id,
      ...(Array.isArray(exam.studentRoster) && exam.studentRoster.length
        ? { _id: { $in: exam.studentRoster } }
        : { class: exam.class._id, status: "active" }),
    })
      .select("firstName middleName lastName admissionNumber")
      .sort({ firstName: 1, lastName: 1 })
      .lean(),
    AssessmentResult.find({
      school: school._id,
      examination: exam._id,
    }).lean(),
  ]);

  const resultMap = new Map(
    results.map((item) => [
      item.student.toString() + ":" + item.examinationSubject.toString(),
      item,
    ]),
  );

  const rows = students.map((student) => {
    const subjects = examSubjects.map((examSubject) => {
      const result = resultMap.get(
        student._id.toString() + ":" + examSubject._id.toString(),
      );
      return {
        examSubject,
        result: result || null,
      };
    });

    const totalScore = subjects.reduce(
      (sum, item) => sum + (item.result?.totalScore || 0),
      0,
    );
    const maxScore = subjects.reduce(
      (sum, item) => sum + item.examSubject.caMax + item.examSubject.examMax,
      0,
    );
    const percentage = maxScore
      ? Math.round((totalScore / maxScore) * 10000) / 100
      : 0;
    const grade = gradeFor(school, percentage, exam.gradingScale);

    return {
      student,
      subjects,
      totalScore: Math.round(totalScore * 100) / 100,
      maxScore,
      percentage,
      grade: grade.grade,
      remark: grade.remark,
    };
  });

  rows.sort((a, b) =>
    b.percentage - a.percentage ||
    b.totalScore - a.totalScore ||
    (a.student.admissionNumber || "").localeCompare(b.student.admissionNumber || ""),
  );

  let rank = 0;
  let previousPercentage = null;
  rows.forEach((row, index) => {
    if (previousPercentage === null || row.percentage !== previousPercentage) {
      rank = index + 1;
    }
    row.position = rank;
    previousPercentage = row.percentage;
  });

  return { examSubjects, rows };
};

/* =========================================================
   ADMIN: EXAMINATION LIST
========================================================= */

router.get(
  "/admin/examinations",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const filter = { school: req.user.school };
      if (req.query.status && ["draft", "open", "closed", "published"].includes(req.query.status)) {
        filter.status = req.query.status;
      }
      if (req.query.term && TERMS.includes(req.query.term)) filter.term = req.query.term;

      const exams = await Examination.find(filter)
        .populate("class", "name section code")
        .populate("createdBy", "firstName lastName")
        .sort({ academicSession: -1, term: 1, createdAt: -1 })
        .lean();

      const rows = await Promise.all(exams.map(async (exam) => {
        const [subjectCount, studentCount, resultCount] = await Promise.all([
          ExaminationSubject.countDocuments({
            school: req.user.school,
            examination: exam._id,
          }),
          Student.countDocuments({
            school: req.user.school,
            class: exam.class?._id,
            status: "active",
          }),
          AssessmentResult.countDocuments({
            school: req.user.school,
            examination: exam._id,
          }),
        ]);
        return {
          ...exam,
          subjectCount,
          studentCount,
          resultCount,
        };
      }));

      return res.render("admin/examinations/index", {
        title: "Examinations & Results — Eduvera",
        user: req.user,
        school: req.school,
        exams: rows,
        terms: TERMS,
        selectedTerm: req.query.term || "",
        selectedStatus: req.query.status || "",
        created: req.query.created === "1",
        updated: req.query.updated === "1",
      });
    } catch (error) {
      console.error("EXAMINATION LIST ERROR:", error);
      return res.status(500).send("Unable to load examinations.");
    }
  },
);

/* =========================================================
   ADMIN: CREATE EXAMINATION
========================================================= */

router.get(
  "/admin/examinations/new",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const classes = await ClassModel.find({
        school: req.user.school,
        status: "active",
      })
        .select("name section code academicSession")
        .sort({ academicSession: -1, name: 1 })
        .lean();

      return res.render("admin/examinations/new", {
        title: "Create Examination — Eduvera",
        user: req.user,
        school: req.school,
        classes,
        terms: TERMS,
        types: TYPES,
        formData: {
          academicSession: req.school.academicSession?.name || "2026/2027",
          term: "First Term",
          assessmentType: "terminal",
        },
        error: null,
      });
    } catch (error) {
      console.error("NEW EXAMINATION FORM ERROR:", error);
      return res.status(500).send("Unable to load the examination form.");
    }
  },
);

router.post(
  "/admin/examinations",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const classId = clean(req.body.classId);
      const name = clean(req.body.name);
      const academicSession = clean(req.body.academicSession);
      const term = clean(req.body.term);
      const assessmentType = clean(req.body.assessmentType);

      if (!idIsValid(classId) || !name || !academicSession ||
          !TERMS.includes(term) || !TYPES.includes(assessmentType)) {
        const classes = await ClassModel.find({
          school: req.user.school,
          status: "active",
        }).select("name section code academicSession").lean();

        return res.status(400).render("admin/examinations/new", {
          title: "Create Examination — Eduvera",
          user: req.user,
          school: req.school,
          classes,
          terms: TERMS,
          types: TYPES,
          formData: req.body,
          error: "Complete all required examination details and select a valid class, term and assessment type.",
        });
      }

      const classDoc = await ClassModel.findOne({
        _id: classId,
        school: req.user.school,
        status: "active",
      });
      if (!classDoc) return res.status(404).send("Active class not found.");

      if (classDoc.academicSession !== academicSession) {
        return res.status(400).send("The selected academic session must match the class academic session.");
      }

      const startDate = req.body.startDate ? new Date(req.body.startDate + "T00:00:00.000Z") : null;
      const endDate = req.body.endDate ? new Date(req.body.endDate + "T00:00:00.000Z") : null;
      if ((startDate && Number.isNaN(startDate.getTime())) ||
          (endDate && Number.isNaN(endDate.getTime())) ||
          (startDate && endDate && endDate < startDate)) {
        return res.status(400).send("Enter valid examination dates. The end date cannot be before the start date.");
      }

      const exam = await Examination.create({
        school: req.user.school,
        class: classDoc._id,
        name,
        academicSession,
        term,
        assessmentType,
        startDate,
        endDate,
        instructions: clean(req.body.instructions),
        createdBy: req.user._id,
        gradingScale: getGradeScale(req.school),
        status: "draft",
      });

      return res.redirect("/admin/examinations/" + exam._id + "?created=1");
    } catch (error) {
      console.error("CREATE EXAMINATION ERROR:", error);
      return res.status(error.code === 11000 ? 409 : 500).send(
        error.code === 11000
          ? "An examination with this name already exists for the selected class, session and term."
          : "Unable to create examination.",
      );
    }
  },
);

/* =========================================================
   ADMIN: EXAMINATION DETAILS AND SUBJECT ALLOCATIONS
========================================================= */

router.get(
  "/admin/examinations/:id",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const exam = await getExam(req.user.school, req.params.id);
      if (!exam) return res.status(404).send("Examination not found.");

      const examSubjects = await ExaminationSubject.find({
        school: req.user.school,
        examination: exam._id,
      })
        .populate("subject", "name code")
        .populate("teacher", "firstName lastName")
        .sort({ createdAt: 1 })
        .lean();

      const progress = await examProgress(exam, examSubjects);

      const availableAssignments = await ClassSubject.find({
        school: req.user.school,
        class: exam.class._id,
        academicSession: exam.academicSession,
        status: "active",
      })
        .populate("subject", "name code status")
        .populate("teacher", "firstName lastName role isActive")
        .sort({ createdAt: 1 })
        .lean();

      const allocatedIds = new Set(examSubjects.map((item) => item.classSubject.toString()));
      const availableSubjects = availableAssignments.filter(
        (item) =>
          item.subject?.status === "active" &&
          item.teacher?.role === "teacher" &&
          item.teacher?.isActive &&
          !allocatedIds.has(item._id.toString()),
      );

      return res.render("admin/examinations/view", {
        title: exam.name + " — Eduvera",
        user: req.user,
        school: req.school,
        exam,
        examSubjects: progress.rows,
        progress,
        availableSubjects,
        created: req.query.created === "1",
        updated: req.query.updated === "1",
        message: req.query.message || "",
      });
    } catch (error) {
      console.error("EXAMINATION DETAILS ERROR:", error);
      return res.status(500).send("Unable to load examination details.");
    }
  },
);

router.post(
  "/admin/examinations/:id/subjects",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const exam = await getExam(req.user.school, req.params.id);
      if (!exam) return res.status(404).send("Examination not found.");
      if (exam.status !== "draft" || ["pending", "approved"].includes(exam.senateExamStatus)) {
        return res.status(409).send("Subject allocations are locked once the examination has been opened or sent for Senate review.");
      }

      const classSubjectId = clean(req.body.classSubjectId);
      if (!idIsValid(classSubjectId)) return res.status(400).send("Choose a valid subject allocation.");

      const allocation = await ClassSubject.findOne({
        _id: classSubjectId,
        school: req.user.school,
        class: exam.class._id,
        academicSession: exam.academicSession,
        status: "active",
      })
        .populate("subject", "status")
        .populate("teacher", "role isActive");

      if (!allocation || !allocation.subject || !allocation.teacher ||
          allocation.subject.status !== "active" ||
          allocation.teacher.role !== "teacher" ||
          !allocation.teacher.isActive) {
        return res.status(400).send("Choose an active class subject with an active assigned teacher.");
      }

      const caMax = Number(req.body.caMax);
      const examMax = Number(req.body.examMax);
      const passMark = Number(req.body.passMark);

      if (!Number.isFinite(caMax) || !Number.isFinite(examMax) ||
          caMax < 0 || examMax < 0 || caMax + examMax < 1 || caMax + examMax > 100 ||
          !Number.isFinite(passMark) || passMark < 0 || passMark > 100) {
        return res.status(400).send("CA and examination maximums must total between 1 and 100. The pass mark must be between 0 and 100.");
      }

      await ExaminationSubject.create({
        school: req.user.school,
        examination: exam._id,
        class: exam.class._id,
        classSubject: allocation._id,
        subject: allocation.subject._id,
        teacher: allocation.teacher._id,
        caMax,
        examMax,
        passMark,
      });

      return res.redirect("/admin/examinations/" + exam._id + "?updated=1");
    } catch (error) {
      console.error("ADD EXAMINATION SUBJECT ERROR:", error);
      return res.status(error.code === 11000 ? 409 : 500).send(
        error.code === 11000
          ? "This subject has already been added to this examination."
          : "Unable to add subject to examination.",
      );
    }
  },
);

router.post(
  "/admin/examinations/:id/subjects/:examSubjectId/delete",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const exam = await getExam(req.user.school, req.params.id);
      if (!exam) return res.status(404).send("Examination not found.");
      if (exam.status !== "draft" || ["pending", "approved"].includes(exam.senateExamStatus)) {
        return res.status(409).send("Subjects cannot be removed after the examination has been opened or sent for Senate review.");
      }

      const examSubject = await ExaminationSubject.findOne({
        _id: req.params.examSubjectId,
        school: req.user.school,
        examination: exam._id,
      });
      if (!examSubject) return res.status(404).send("Examination subject not found.");

      const resultCount = await AssessmentResult.countDocuments({
        school: req.user.school,
        examinationSubject: examSubject._id,
      });
      if (resultCount) {
        return res.status(409).send("This subject has entered results. Remove or correct those results before removing the subject.");
      }

      await examSubject.deleteOne();
      return res.redirect("/admin/examinations/" + exam._id + "?updated=1");
    } catch (error) {
      console.error("REMOVE EXAMINATION SUBJECT ERROR:", error);
      return res.status(500).send("Unable to remove the examination subject.");
    }
  },
);

/* =========================================================
   ADMIN: OPEN, CLOSE, REOPEN AND PUBLISH
========================================================= */

router.post(
  "/admin/examinations/:id/status",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const exam = await Examination.findOne({
        _id: req.params.id,
        school: req.user.school,
      });
      if (!exam) return res.status(404).send("Examination not found.");

      const action = clean(req.body.action);
      if (exam.status === "published") {
        return res.status(409).send("Published examinations are locked. Create a formal correction process before changing published results.");
      }

      if (action === "open" && exam.status === "draft") {
        if (exam.senateExamStatus !== "approved") {
          return res.status(409).send("Senate must approve the examination before teachers can enter marks.");
        }
        exam.status = "open";
      } else if (action === "open" && exam.status === "closed") {
        if (!["not_submitted", "rejected"].includes(exam.senateResultsStatus || "not_submitted")) {
          return res.status(409).send("Results that are pending or approved by Senate cannot be reopened.");
        }
        const reopenNote = clean(req.body.note).slice(0, 1000);
        if (exam.senateResultsStatus === "rejected" && reopenNote.length < 5) {
          return res.status(400).send("A reason of at least five characters is required when reopening returned results.");
        }
        exam.status = "open";
        if (exam.senateResultsStatus === "rejected") {
          await SenateDecision.create({
            school: req.user.school,
            actor: req.user._id,
            action: "results_reopened",
            targetType: "examination",
            targetId: exam._id,
            sessionName: exam.academicSession,
            note: reopenNote,
            metadata: { examinationName: exam.name },
          });
        }
      } else if (action === "close" && exam.status === "open") {
        exam.status = "closed";
      } else if (action === "publish" && exam.status === "closed") {
        const examSubjects = await ExaminationSubject.find({
          school: req.user.school,
          examination: exam._id,
        }).populate("subject", "name code").lean();

        const activeStudents = await Student.find({
          school: req.user.school,
          class: exam.class,
          status: "active",
        }).select("_id").lean();

        if (!examSubjects.length || !activeStudents.length) {
          return res.status(409).send("Add at least one subject and ensure the class has active students before publishing.");
        }

        const activeStudentIds = new Set(activeStudents.map((student) => student._id.toString()));
        const incomplete = [];

        for (const item of examSubjects) {
          const resultStudentIds = await AssessmentResult.distinct("student", {
            school: req.user.school,
            examination: exam._id,
            examinationSubject: item._id,
          });
          const covered = new Set(
            resultStudentIds
              .map((studentId) => studentId.toString())
              .filter((studentId) => activeStudentIds.has(studentId)),
          );
          if (covered.size !== activeStudents.length) {
            incomplete.push({
              subject: item.subject?.name || "Selected subject",
              missing: activeStudents.length - covered.size,
            });
          }
        }

        if (incomplete.length) {
          return res.status(409).send(
            "Results are incomplete. " + incomplete[0].subject +
            " has " + incomplete[0].missing +
            " active student result(s) missing. Complete all marks before publishing.",
          );
        }

        if (exam.senateExamStatus !== "approved") {
          return res.status(409).send("This examination has not received Senate approval.");
        }
        if (exam.senateResultsStatus !== "approved" ||
            examSubjects.some((item) => item.senateResultsStatus !== "approved")) {
          return res.status(409).send("Senate must approve every subject result before the examination can be published to students.");
        }

        exam.studentRoster = activeStudents.map((student) => student._id);
        exam.status = "published";
        exam.publishedAt = new Date();
        exam.publishedBy = req.user._id;
      } else {
        return res.status(400).send("This examination status transition is not allowed.");
      }

      await exam.save();
      return res.redirect("/admin/examinations/" + exam._id + "?updated=1");
    } catch (error) {
      console.error("CHANGE EXAMINATION STATUS ERROR:", error);
      return res.status(500).send("Unable to update examination status.");
    }
  },
);

/* =========================================================
   ADMIN AND TEACHER: MARK ENTRY AND REVIEW
========================================================= */

router.get(
  "/admin/examinations/:id/subjects/:examSubjectId/marks",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const exam = await getExam(req.user.school, req.params.id);
      const examSubject = await getExamSubject(req.user.school, req.params.id, req.params.examSubjectId);
      if (!exam || !examSubject) return res.status(404).send("Examination subject not found.");
      return await renderMarkSheet(req, res, exam, examSubject);
    } catch (error) {
      console.error("ADMIN MARK SHEET ERROR:", error);
      return res.status(500).send("Unable to load the mark sheet.");
    }
  },
);

router.post(
  "/admin/examinations/:id/subjects/:examSubjectId/marks",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const exam = await getExam(req.user.school, req.params.id);
      const examSubject = await getExamSubject(req.user.school, req.params.id, req.params.examSubjectId);
      if (!exam || !examSubject) return res.status(404).send("Examination subject not found.");
      return await saveMarks(req, res, exam, examSubject);
    } catch (error) {
      console.error("ADMIN SAVE MARKS ERROR:", error);
      return res.status(500).send("Unable to save student marks.");
    }
  },
);

async function saveMarks(req, res, exam, examSubject) {
  if (exam.status !== "open") {
    return res.status(409).send("This examination is not open for mark entry.");
  }
  if (["pending", "approved"].includes(examSubject.senateResultsStatus)) {
    return res.status(409).send("These marks have been submitted to or approved by Senate and are locked.");
  }
  if (!canManageExamSubject(req, examSubject)) {
    return res.status(403).send("You are not assigned to enter marks for this subject.");
  }

  const students = await Student.find({
    school: req.user.school,
    class: exam.class._id,
    status: "active",
  })
    .select("_id firstName lastName")
    .lean();

  if (!students.length) {
    return res.status(400).send("There are no active students in this class.");
  }

  const submitted = req.body.scores;
  if (!submitted || typeof submitted !== "object" || Array.isArray(submitted)) {
    return res.status(400).send("No student marks were submitted.");
  }

  const studentIdSet = new Set(students.map((item) => item._id.toString()));
  if (Object.keys(submitted).some((id) => !studentIdSet.has(id))) {
    return res.status(400).send("The mark sheet contains a student who is not on this class register.");
  }

  const currentResults = await AssessmentResult.find({
    school: req.user.school,
    examination: exam._id,
    examinationSubject: examSubject._id,
    student: { $in: students.map((item) => item._id) },
  });
  const existingMap = new Map(currentResults.map((item) => [item.student.toString(), item]));

  const normalized = [];
  for (const student of students) {
    const id = student._id.toString();
    const value = submitted[id];
    if (!value) continue;

    const payload = getScorePayload(value);
    if (payload.error) {
      return await renderMarkSheet(req, res, exam, examSubject, {
        status: 400,
        error: payload.error + " Student: " + student.firstName + " " + student.lastName + ".",
        correctionReason: clean(req.body.correctionReason),
        submittedScores: submitted,
      });
    }
    if (payload.blank) continue;
    if (payload.ca < 0 || payload.ca > examSubject.caMax ||
        payload.exam < 0 || payload.exam > examSubject.examMax) {
      return await renderMarkSheet(req, res, exam, examSubject, {
        status: 400,
        error: student.firstName + " " + student.lastName +
          ": CA must be between 0 and " + examSubject.caMax +
          ", and examination marks must be between 0 and " + examSubject.examMax + ".",
        correctionReason: clean(req.body.correctionReason),
        submittedScores: submitted,
      });
    }

    normalized.push({ student, ca: payload.ca, exam: payload.exam });
  }

  if (!normalized.length) {
    return res.status(400).send("Enter marks for at least one student.");
  }

  const correctionReason = clean(req.body.correctionReason).slice(0, 500);
  const changedRows = normalized.filter((item) => {
    const existing = existingMap.get(item.student._id.toString());
    return existing && (
      existing.caScore !== item.ca ||
      existing.examScore !== item.exam
    );
  });

  if (changedRows.length && !correctionReason) {
    return await renderMarkSheet(req, res, exam, examSubject, {
      status: 400,
      error: "A correction reason is required when changing marks that were previously saved.",
      correctionReason,
      submittedScores: submitted,
    });
  }

  for (const item of normalized) {
    const studentId = item.student._id.toString();
    const existing = existingMap.get(studentId);
    const totalScore = Math.round((item.ca + item.exam) * 100) / 100;
    const maxScore = examSubject.caMax + examSubject.examMax;
    const percentage = Math.round((totalScore / maxScore) * 10000) / 100;
    const grading = gradeFor(req.school, percentage, exam.gradingScale);
    const resultRemark = percentage >= examSubject.passMark ? grading.remark : "Below pass mark";

    if (existing) {
      if (existing.caScore === item.ca && existing.examScore === item.exam) continue;
      existing.history.push({
        previousCaScore: existing.caScore,
        previousExamScore: existing.examScore,
        newCaScore: item.ca,
        newExamScore: item.exam,
        reason: correctionReason,
        changedBy: req.user._id,
        changedAt: new Date(),
      });
      existing.caScore = item.ca;
      existing.examScore = item.exam;
      existing.totalScore = totalScore;
      existing.maxScore = maxScore;
      existing.percentage = percentage;
      existing.grade = grading.grade;
      existing.remark = resultRemark;
      existing.updatedBy = req.user._id;
      await existing.save();
    } else {
      await AssessmentResult.create({
        school: req.user.school,
        examination: exam._id,
        examinationSubject: examSubject._id,
        class: exam.class._id,
        student: item.student._id,
        subject: examSubject.subject._id || examSubject.subject,
        teacher: examSubject.teacher._id || examSubject.teacher,
        caScore: item.ca,
        examScore: item.exam,
        totalScore,
        maxScore,
        percentage,
        grade: grading.grade,
        remark: resultRemark,
        enteredBy: req.user._id,
        updatedBy: req.user._id,
      });
    }
  }

  const basePath = req.user.role === "teacher" ? "/teacher" : "/admin";
  return res.redirect(
    basePath + "/examinations/" + exam._id +
    "/subjects/" + examSubject._id + "/marks?saved=1",
  );
}

router.get(
  "/teacher/examinations",
  protect,
  requireRole("teacher"),
  loadSchool,
  async (req, res) => {
    try {
      const allocations = await ExaminationSubject.find({
        school: req.user.school,
        teacher: req.user._id,
      })
        .populate({
          path: "examination",
          select: "name term academicSession status startDate endDate class",
          populate: { path: "class", select: "name section code" },
        })
        .populate("subject", "name code")
        .sort({ createdAt: -1 })
        .lean();

      const rows = allocations.filter((item) => item.examination);
      return res.render("teacher/examinations/index", {
        title: "My Assessments — Eduvera",
        user: req.user,
        school: req.school,
        allocations: rows,
      });
    } catch (error) {
      console.error("TEACHER EXAMINATION LIST ERROR:", error);
      return res.status(500).send("Unable to load your assessments.");
    }
  },
);

router.get(
  "/teacher/examinations/:id/subjects/:examSubjectId/marks",
  protect,
  requireRole("teacher"),
  loadSchool,
  async (req, res) => {
    try {
      const exam = await getExam(req.user.school, req.params.id);
      const examSubject = await getTeacherExamSubject(
        req.user.school,
        req.params.id,
        req.params.examSubjectId,
        req.user._id,
      );
      if (!exam || !examSubject) {
        return res.status(404).send("This assessment is not assigned to you.");
      }
      return await renderMarkSheet(req, res, exam, examSubject, {
        saved: req.query.saved === "1",
        submitted: req.query.submitted === "1",
      });
    } catch (error) {
      console.error("TEACHER MARK SHEET ERROR:", error);
      return res.status(500).send("Unable to load the mark sheet.");
    }
  },
);

router.post(
  "/teacher/examinations/:id/subjects/:examSubjectId/marks",
  protect,
  requireRole("teacher"),
  loadSchool,
  async (req, res) => {
    try {
      const exam = await getExam(req.user.school, req.params.id);
      const examSubject = await getTeacherExamSubject(
        req.user.school,
        req.params.id,
        req.params.examSubjectId,
        req.user._id,
      );
      if (!exam || !examSubject) {
        return res.status(404).send("This assessment is not assigned to you.");
      }
      return await saveMarks(req, res, exam, examSubject);
    } catch (error) {
      console.error("TEACHER SAVE MARKS ERROR:", error);
      return res.status(500).send("Unable to save marks.");
    }
  },
);

/* =========================================================
   ADMIN: REPORT CARDS FOR A PUBLISHED EXAM
========================================================= */

router.get(
  "/admin/examinations/:id/report-cards",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const exam = await getExam(req.user.school, req.params.id);
      if (!exam) return res.status(404).send("Examination not found.");
      if (exam.status !== "published") {
        return res.status(409).send("Publish this examination before generating official report cards.");
      }

      const report = await buildReportRows(req.school, exam);
      return res.render("admin/examinations/report-cards", {
        title: "Report Cards — " + exam.name,
        user: req.user,
        school: req.school,
        exam,
        examSubjects: report.examSubjects,
        rows: report.rows,
      });
    } catch (error) {
      console.error("REPORT CARD LIST ERROR:", error);
      return res.status(500).send("Unable to generate report cards.");
    }
  },
);

router.get(
  "/admin/examinations/:id/report-cards/:studentId",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const exam = await getExam(req.user.school, req.params.id);
      if (!exam) return res.status(404).send("Examination not found.");
      if (exam.status !== "published") {
        return res.status(409).send("Official report cards are available after results are published.");
      }

      const report = await buildReportRows(req.school, exam);
      const row = report.rows.find(
        (item) => item.student._id.toString() === req.params.studentId,
      );
      if (!row) return res.status(404).send("Student not found in this class.");

      return res.render("admin/examinations/report-card", {
        title: "Report Card — " + exam.name,
        user: req.user,
        school: req.school,
        exam,
        examSubjects: report.examSubjects,
        report: row,
        totalStudents: report.rows.length,
      });
    } catch (error) {
      console.error("STUDENT REPORT CARD ERROR:", error);
      return res.status(500).send("Unable to generate this report card.");
    }
  },
);

/* =========================================================
   ADMIN: SCHOOL GRADING SCALE
========================================================= */

router.get(
  "/admin/grading-scale",
  protect,
  requireRole("school_admin"),
  loadSchool,
  (req, res) => {
    return res.render("admin/examinations/grading", {
      title: "Grading Scale — Eduvera",
      user: req.user,
      school: req.school,
      grades: getGradeScale(req.school),
      saved: req.query.saved === "1",
      error: null,
    });
  },
);

router.post(
  "/admin/grading-scale",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const submitted = req.body.grades;
      if (!submitted || typeof submitted !== "object") {
        return res.status(400).send("Enter a grading scale.");
      }

      const rows = Array.isArray(submitted) ? submitted : Object.values(submitted);
      const grades = rows.map((row) => ({
        grade: clean(row.grade).toUpperCase(),
        minScore: Number(row.minScore),
        remark: clean(row.remark),
      })).filter((row) => row.grade || row.remark);

      const uniqueGrades = new Set(grades.map((row) => row.grade));
      const uniqueScores = new Set(grades.map((row) => row.minScore));

      if (!grades.length ||
          grades.some((row) =>
            !/^[A-Z][A-Z0-9+_-]{0,4}$/.test(row.grade) ||
            !Number.isInteger(row.minScore) ||
            row.minScore < 0 || row.minScore > 100 ||
            !row.remark
          ) ||
          uniqueGrades.size !== grades.length ||
          uniqueScores.size !== grades.length ||
          !grades.some((row) => row.minScore === 0)) {
        return res.status(400).render("admin/examinations/grading", {
          title: "Grading Scale — Eduvera",
          user: req.user,
          school: req.school,
          grades,
          saved: false,
          error: "Use unique grade names and minimum scores from 0 to 100, include a grade starting at 0, and provide a remark for each grade.",
        });
      }

      grades.sort((a, b) => b.minScore - a.minScore);
      req.school.academicSettings = {
        ...(req.school.academicSettings?.toObject?.() || req.school.academicSettings || {}),
        gradingScale: grades,
      };
      await req.school.save();

      return res.redirect("/admin/examinations/grading?saved=1");
    } catch (error) {
      console.error("SAVE GRADING SCALE ERROR:", error);
      return res.status(500).send("Unable to save the grading scale.");
    }
  },
);

module.exports = router;
