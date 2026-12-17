const express = require("express");
const mongoose = require("mongoose");

const School = require("../models/School");
const Student = require("../models/Student");
const User = require("../models/User");
const ParentStudent = require("../models/ParentStudent");
const AttendanceRecord = require("../models/AttendanceRecord");
const Examination = require("../models/Examination");
const AssessmentResult = require("../models/AssessmentResult");
const TimetableEntry = require("../models/TimetableEntry");
const FeeInvoice = require("../models/FeeInvoice");
const FeePayment = require("../models/FeePayment");
const HostelAllocation = require("../models/HostelAllocation");
const TransportAllocation = require("../models/TransportAllocation");
const LibraryLoan = require("../models/LibraryLoan");

const { protect, requireRole } = require("../middleware/auth");
const { filterParentLinksToSchool } = require("../utils/portalAccess");

const router = express.Router();

const WEEKDAYS = [
  { key: "monday", label: "Monday" },
  { key: "tuesday", label: "Tuesday" },
  { key: "wednesday", label: "Wednesday" },
  { key: "thursday", label: "Thursday" },
  { key: "friday", label: "Friday" },
  { key: "saturday", label: "Saturday" },
  { key: "sunday", label: "Sunday" },
];

const SECTION_LABELS = {
  results: "Academic results",
  attendance: "Attendance history",
  timetable: "Class timetable",
  fees: "School fees",
};

const clean = (value) => String(value ?? "").trim();
const isId = (value) => mongoose.isValidObjectId(value);
const formatMoney = (value) =>
  Number(value || 0).toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const dayLabel = (key) => WEEKDAYS.find((day) => day.key === key)?.label || key;

const ensurePortalPasswordChanged = (req, res, next) => {
  if (req.user.mustChangePassword) {
    return res.redirect("/account/password?required=1");
  }
  return next();
};

const loadSchool = async (schoolId) => School.findById(schoolId);

const resolvePortalStudent = async (req, requestedStudentId = "") => {
  if (req.user.role === "student") {
    const student = await Student.findOne({
      school: req.user.school,
      portalUser: req.user._id,
    }).populate("class", "name section code academicSession status").lean();

    if (!student) {
      return { error: "Your student profile is not linked to this account. Contact your school administrator." };
    }
    if (student.status !== "active") {
      return { error: "Your student record is currently inactive. Contact your school administrator.", status: 403 };
    }
    return { student, children: [] };
  }

  if (req.user.role !== "parent") {
    return { error: "This account does not have a student or parent portal." };
  }

  const links = await ParentStudent.find({
    school: req.user.school,
    parent: req.user._id,
    status: "active",
  })
    .populate({
      path: "student",
      populate: { path: "class", select: "name section code academicSession status" },
    })
    .sort({ createdAt: 1 })
    .lean();

  const children = filterParentLinksToSchool(links, req.user.school)
    .map((link) => ({
      linkId: link._id,
      relationship: link.relationship,
      student: link.student,
    }));

  if (!children.length) {
    return { student: null, children: [], noLinkedChildren: true };
  }

  let selected = children[0];
  if (requestedStudentId) {
    if (!isId(requestedStudentId)) {
      return { error: "The selected student is not linked to this parent account.", status: 404 };
    }
    selected = children.find(
      (item) => item.student._id.toString() === requestedStudentId,
    );
    if (!selected) {
      return { error: "The selected student is not linked to this parent account.", status: 404 };
    }
  }

  return {
    student: selected.student,
    children,
    selectedRelationship: selected.relationship,
  };
};

const loadStudentData = async (school, student) => {
  if (!student) {
    return {
      session: school.academicSession?.name || "",
      attendance: [],
      attendanceSummary: { present: 0, absent: 0, late: 0, excused: 0, total: 0, rate: 0 },
      publishedExams: [],
      resultGroups: [],
      invoices: [],
      payments: [],
      invoiceSummary: { billed: 0, paid: 0, balance: 0 },
      timetable: [],
      hostelAllocation: null,
      transportAllocation: null,
      libraryLoans: [],
      weekdayGroups: WEEKDAYS.map((day) => ({ ...day, entries: [] })),
    };
  }

  const session =
    student.class?.academicSession ||
    student.academicSession ||
    school.academicSession?.name ||
    "";

  const classId = student.class?._id || student.class;

  const [
    attendance,
    attendanceCounts,
    publishedExams,
    invoices,
    invoiceSummaryRows,
    payments,
    timetable,
    hostelAllocation,
    transportAllocation,
    libraryLoans,
  ] = await Promise.all([
      AttendanceRecord.find({
        school: school._id,
        student: student._id,
        ...(session ? { academicSession: session } : {}),
      })
        .sort({ date: -1 })
        .limit(90)
        .populate("markedBy", "firstName lastName")
        .lean(),

      AttendanceRecord.aggregate([
        {
          $match: {
            school: school._id,
            student: student._id,
            ...(session ? { academicSession: session } : {}),
          },
        },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]),

      Examination.find({
        school: school._id,
        status: "published",
        $and: [
          {
            $or: [
              { senateExamStatus: "approved" },
              { senateExamStatus: { $exists: false } },
            ],
          },
          {
            $or: [
              { senateResultsStatus: "approved" },
              { senateResultsStatus: { $exists: false } },
            ],
          },
          classId
            ? {
                $or: [
                  { studentRoster: student._id },
                  { class: classId, academicSession: session },
                ],
              }
            : { studentRoster: student._id },
        ],
      })
        .sort({ publishedAt: -1, createdAt: -1 })
        .limit(60)
        .lean(),

      FeeInvoice.find({
        school: school._id,
        student: student._id,
        status: { $ne: "cancelled" },
      })
        .sort({ dueDate: -1, createdAt: -1 })
        .limit(60)
        .lean(),

      FeeInvoice.aggregate([
        {
          $match: {
            school: school._id,
            student: student._id,
            status: { $ne: "cancelled" },
          },
        },
        {
          $group: {
            _id: null,
            billed: { $sum: "$netAmount" },
            paid: { $sum: "$amountPaid" },
            balance: { $sum: "$balance" },
          },
        },
      ]),

      FeePayment.find({
        school: school._id,
        student: student._id,
      })
        .sort({ paymentDate: -1, createdAt: -1 })
        .limit(60)
        .populate("invoice", "invoiceNumber feeName")
        .lean(),

      classId
        ? TimetableEntry.find({
            school: school._id,
            class: classId,
            academicSession: session,
          })
            .populate("subject", "name code")
            .populate("teacher", "firstName lastName")
            .populate("period", "name startTime endTime sortOrder isBreak")
            .lean()
        : Promise.resolve([]),

      HostelAllocation.findOne({
        school: school._id,
        student: student._id,
        status: "active",
      })
        .populate("hostel", "name wardenName wardenPhone")
        .populate("room", "name floor")
        .lean(),

      TransportAllocation.findOne({
        school: school._id,
        student: student._id,
        status: "active",
      })
        .populate("route", "name code direction stops feePerSession academicSession")
        .populate("bus", "name registrationNumber driverName driverPhone attendantName")
        .lean(),

      LibraryLoan.find({
        school: school._id,
        student: student._id,
        status: { $in: ["borrowed", "returned"] },
      })
        .populate("book", "title author category")
        .populate("copy", "accessionNumber")
        .sort({ borrowedAt: -1 })
        .limit(12)
        .lean(),
    ]);

  const visibleExams = publishedExams.filter((exam) =>
    !Array.isArray(exam.studentRoster) ||
    exam.studentRoster.length === 0 ||
    exam.studentRoster.some((id) => id.toString() === student._id.toString()),
  );

  const results = visibleExams.length
    ? await AssessmentResult.find({
        school: school._id,
        student: student._id,
        examination: { $in: visibleExams.map((exam) => exam._id) },
      })
        .populate("subject", "name code")
        .lean()
    : [];

  const resultGroups = visibleExams.map((exam) => ({
    exam,
    results: results
      .filter((result) => result.examination.toString() === exam._id.toString())
      .sort((a, b) => (a.subject?.name || "").localeCompare(b.subject?.name || "")),
  })).filter((group) => group.results.length > 0);

  const counts = attendanceCounts.reduce((summary, item) => {
    if (Object.prototype.hasOwnProperty.call(summary, item._id)) {
      summary[item._id] = item.count;
    }
    return summary;
  }, { present: 0, absent: 0, late: 0, excused: 0 });

  const attendanceTotal = counts.present + counts.absent + counts.late;
  const attendanceSummary = {
    ...counts,
    total: counts.present + counts.absent + counts.late + counts.excused,
    rate: attendanceTotal
      ? Math.round(((counts.present + counts.late) / attendanceTotal) * 100)
      : 0,
  };

  const invoiceSummary = invoiceSummaryRows[0] || {
    billed: 0,
    paid: 0,
    balance: 0,
  };

  const dayOrder = new Map(WEEKDAYS.map((day, index) => [day.key, index]));
  timetable.sort((a, b) => {
    const dayDifference = (dayOrder.get(a.dayOfWeek) ?? 99) - (dayOrder.get(b.dayOfWeek) ?? 99);
    if (dayDifference) return dayDifference;
    return (a.period?.sortOrder || 0) - (b.period?.sortOrder || 0);
  });

  const weekdayGroups = WEEKDAYS.map((day) => ({
    ...day,
    entries: timetable.filter((entry) => entry.dayOfWeek === day.key),
  }));

  return {
    session,
    attendance,
    attendanceSummary,
    publishedExams: visibleExams,
    resultGroups,
    invoices,
    payments,
    invoiceSummary,
    timetable,
    hostelAllocation,
    transportAllocation,
    libraryLoans,
    weekdayGroups,
  };
};

const renderPortal = async (req, res, options = {}) => {
  try {
    const school = await loadSchool(req.user.school);
    if (!school) return res.status(404).send("Your school could not be found.");

    const portal = await resolvePortalStudent(req, req.query.studentId || "");
    if (portal.error) {
      return res.status(portal.status || 403).send(portal.error);
    }

    const data = await loadStudentData(school, portal.student);
    const isParent = req.user.role === "parent";
    const rootPath = isParent ? "/parent" : "/student";
    const studentId = portal.student?._id?.toString() || "";
    const querySuffix = isParent && studentId ? "?studentId=" + encodeURIComponent(studentId) : "";

    const section = portal.student ? (options.section || "") : "";
    const view = section ? "portal/section" : "portal/dashboard";

    return res.render(view, {
      title: section
        ? SECTION_LABELS[section] + " — Eduvera"
        : (isParent ? "Parent Portal — Eduvera" : "Student Portal — Eduvera"),
      user: req.user,
      school,
      student: portal.student,
      children: portal.children || [],
      noLinkedChildren: portal.noLinkedChildren === true,
      selectedRelationship: portal.selectedRelationship || "",
      isParent,
      rootPath,
      studentId,
      querySuffix,
      section,
      sectionTitle: SECTION_LABELS[section] || "",
      data,
      formatMoney,
      dayLabel,
    });
  } catch (error) {
    console.error("STUDENT/PARENT PORTAL ERROR:", error);
    return res.status(500).send("Unable to load this portal page.");
  }
};

/* =========================================================
   STUDENT AND PARENT DASHBOARDS
========================================================= */

router.get(
  "/student/dashboard",
  protect,
  requireRole("student"),
  ensurePortalPasswordChanged,
  (req, res) => renderPortal(req, res),
);

router.get(
  "/parent/dashboard",
  protect,
  requireRole("parent"),
  ensurePortalPasswordChanged,
  (req, res) => renderPortal(req, res),
);

for (const section of Object.keys(SECTION_LABELS)) {
  router.get(
    "/student/" + section,
    protect,
    requireRole("student"),
    ensurePortalPasswordChanged,
    (req, res) => renderPortal(req, res, { section }),
  );

  router.get(
    "/parent/" + section,
    protect,
    requireRole("parent"),
    ensurePortalPasswordChanged,
    (req, res) => renderPortal(req, res, { section }),
  );
}

/* =========================================================
   SECURE PORTAL RECEIPTS
========================================================= */

const renderPortalReceipt = async (req, res, role) => {
  try {
    const school = await loadSchool(req.user.school);
    if (!school) return res.status(404).send("School not found.");

    let student;
    if (role === "student") {
      student = await Student.findOne({
        school: req.user.school,
        portalUser: req.user._id,
        status: "active",
      }).lean();
    } else {
      const links = await ParentStudent.find({
        school: req.user.school,
        parent: req.user._id,
        status: "active",
      }).select("student").lean();

      const linkedIds = links.map((item) => item.student);
      student = await Student.findOne({
        _id: { $in: linkedIds },
        school: req.user.school,
      }).lean();
    }

    if (!student) return res.status(404).send("Student profile not found.");

    const payment = await FeePayment.findOne({
      _id: req.params.paymentId,
      school: req.user.school,
      student: student._id,
    })
      .populate("student", "firstName middleName lastName admissionNumber")
      .populate("invoice", "invoiceNumber feeName")
      .populate("receivedBy", "firstName lastName")
      .lean();

    if (!payment) return res.status(404).send("Receipt not found.");

    return res.render("portal/receipt", {
      title: payment.paymentNumber + " — Payment Receipt",
      school,
      payment,
      formatMoney,
      paymentMethodLabel: {
        cash: "Cash",
        bank_transfer: "Bank transfer",
        pos: "POS",
        cheque: "Cheque",
        other: "Other",
      }[payment.method] || payment.method,
      returnUrl: role === "parent"
        ? "/parent/fees"
        : "/student/fees",
      returnQuery: role === "parent"
        ? "?studentId=" + student._id.toString()
        : "",
    });
  } catch (error) {
    console.error("PORTAL RECEIPT ERROR:", error);
    return res.status(500).send("Unable to load this payment receipt.");
  }
};

router.get(
  "/student/receipts/:paymentId",
  protect,
  requireRole("student"),
  ensurePortalPasswordChanged,
  (req, res) => renderPortalReceipt(req, res, "student"),
);

router.get(
  "/parent/receipts/:paymentId",
  protect,
  requireRole("parent"),
  ensurePortalPasswordChanged,
  (req, res) => renderPortalReceipt(req, res, "parent"),
);

/* =========================================================
   FIRST-LOGIN AND ACCOUNT PASSWORD CHANGE
========================================================= */

router.get("/account/password", protect, (req, res) => {
  return res.render("portal/password", {
    title: "Change Password — Eduvera",
    user: req.user,
    required: req.query.required === "1" || req.user.mustChangePassword,
    error: null,
    saved: req.query.saved === "1",
  });
});

router.post("/account/password", protect, async (req, res) => {
  try {
    const currentPassword = clean(req.body.currentPassword);
    const newPassword = String(req.body.newPassword || "");
    const confirmPassword = String(req.body.confirmPassword || "");

    const renderError = (message, status = 400) =>
      res.status(status).render("portal/password", {
        title: "Change Password — Eduvera",
        user: req.user,
        required: req.user.mustChangePassword,
        error: message,
        saved: false,
      });

    if (!currentPassword || !newPassword || !confirmPassword) {
      return renderError("Complete all password fields.");
    }
    if (newPassword.length < 8) {
      return renderError("Your new password must contain at least 8 characters.");
    }
    if (newPassword !== confirmPassword) {
      return renderError("The new password and confirmation do not match.");
    }
    if (currentPassword === newPassword) {
      return renderError("Choose a different password from your current password.");
    }

    const user = await User.findOne({
      _id: req.user._id,
      school: req.user.school,
    }).select("+password");

    if (!user || !(await user.comparePassword(currentPassword))) {
      return renderError("Your current password is incorrect.", 401);
    }

    user.password = newPassword;
    user.mustChangePassword = false;
    await user.save();

    if (user.role === "student") return res.redirect("/student/dashboard?passwordChanged=1");
    if (user.role === "parent") return res.redirect("/parent/dashboard?passwordChanged=1");
    if (user.role === "teacher") return res.redirect("/teacher/dashboard?passwordChanged=1");
    return res.redirect("/admin/dashboard?passwordChanged=1");
  } catch (error) {
    console.error("ACCOUNT PASSWORD CHANGE ERROR:", error);
    return res.status(500).send("Unable to update your password.");
  }
});

module.exports = router;
