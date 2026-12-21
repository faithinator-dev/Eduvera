const express = require("express");
const mongoose = require("mongoose");

const School = require("../models/School");
const AcademicSession = require("../models/AcademicSession");
const Student = require("../models/Student");
const User = require("../models/User");
const ClassModel = require("../models/Class");
const AttendanceRecord = require("../models/AttendanceRecord");
const AssessmentResult = require("../models/AssessmentResult");
const Examination = require("../models/Examination");
const FeeInvoice = require("../models/FeeInvoice");
const FeePayment = require("../models/FeePayment");
const PayrollRun = require("../models/PayrollRun");
const StaffLeave = require("../models/StaffLeave");
const { protect, requireRole } = require("../middleware/auth");

const router = express.Router();
const clean = (value) => String(value ?? "").trim();
const isDateKey = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return false;
  const date = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const dateKey = (date) => date.toISOString().slice(0, 10);
const todayKey = () => new Intl.DateTimeFormat("en-CA", {
  timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit"
}).format(new Date());
const toUtc = (key) => new Date(key + "T00:00:00.000Z");
const dayAfter = (key) => { const d = toUtc(key); d.setUTCDate(d.getUTCDate() + 1); return d; };
const money = (value) => Number(value || 0).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const round = (value) => Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
const csvCell = (value) => {
  let text = String(value ?? "");
  if (/^[=+@\-\t\r]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
};

const loadSchool = async (req, res, next) => {
  try {
    if (!req.user?.school) return res.status(401).send("School information is missing.");
    const school = await School.findById(req.user.school);
    if (!school) return res.status(404).send("School not found.");
    req.school = school;
    return next();
  } catch (error) {
    console.error("ANALYTICS SCHOOL:", error);
    return res.status(500).send("Unable to load school information.");
  }
};

const buildReport = async (schoolId, fromKey, toKey, selectedSession) => {
  const schoolObjectId = new mongoose.Types.ObjectId(schoolId);
  const from = toUtc(fromKey);
  const until = dayAfter(toKey);
  const dateRange = { $gte: from, $lt: until };
  const [studentCount, classCount, teacherCount, staffCount, sessions, attendanceRows,
    resultRows, gradeRows, invoiceRows, paymentRows, payrollRows, leaveRows, classRows] = await Promise.all([
    Student.countDocuments({ school: schoolId, status: "active", ...(selectedSession ? { academicSession: selectedSession } : {}) }),
    ClassModel.countDocuments({ school: schoolId, status: "active", ...(selectedSession ? { academicSession: selectedSession } : {}) }),
    User.countDocuments({ school: schoolId, role: "teacher", isActive: true }),
    User.countDocuments({ school: schoolId, role: { $in: ["staff", "sub_teacher", "bursar", "librarian"] }, isActive: true }),
    AcademicSession.find({ school: schoolId }).select("name").sort({ name: -1 }).lean(),
    AttendanceRecord.aggregate([
      { $match: { school: schoolObjectId, date: dateRange, ...(selectedSession ? { academicSession: selectedSession } : {}) } },
      { $group: { _id: "$status", count: { $sum: 1 } } }
    ]),
    AssessmentResult.aggregate([
      { $match: { school: schoolObjectId, updatedAt: dateRange, ...(selectedSession ? {} : {}) } },
      { $lookup: { from: "examinations", localField: "examination", foreignField: "_id", as: "exam" } },
      { $unwind: "$exam" },
      { $match: { "exam.school": schoolObjectId, "exam.status": "published", ...(selectedSession ? { "exam.academicSession": selectedSession } : {}) } },
      { $group: { _id: null, average: { $avg: "$percentage" }, resultCount: { $sum: 1 }, studentSet: { $addToSet: "$student" } } },
      { $project: { average: 1, resultCount: 1, studentsAssessed: { $size: "$studentSet" } } }
    ]),
    AssessmentResult.aggregate([
      { $match: { school: schoolObjectId, updatedAt: dateRange } },
      { $lookup: { from: "examinations", localField: "examination", foreignField: "_id", as: "exam" } },
      { $unwind: "$exam" },
      { $match: { "exam.school": schoolObjectId, "exam.status": "published", ...(selectedSession ? { "exam.academicSession": selectedSession } : {}) } },
      { $group: { _id: "$grade", count: { $sum: 1 }, average: { $avg: "$percentage" } } },
      { $sort: { _id: 1 } }
    ]),
    FeeInvoice.aggregate([
      { $match: { school: schoolObjectId, status: { $ne: "cancelled" }, ...(selectedSession ? { academicSession: selectedSession } : {}), createdAt: dateRange } },
      { $group: { _id: null, count: { $sum: 1 }, billed: { $sum: "$netAmount" }, collected: { $sum: "$amountPaid" }, outstanding: { $sum: "$balance" } } }
    ]),
    FeePayment.aggregate([
      { $match: { school: schoolObjectId, paymentDate: dateRange, ...(selectedSession ? { academicSession: selectedSession } : {}) } },
      { $group: { _id: "$method", count: { $sum: 1 }, amount: { $sum: "$amount" } } },
      { $sort: { amount: -1 } }
    ]),
    PayrollRun.aggregate([
      { $match: { school: schoolObjectId, createdAt: dateRange } },
      { $unwind: "$entries" },
      { $group: { _id: null, entries: { $sum: 1 }, gross: { $sum: "$entries.grossPay" }, net: { $sum: "$entries.netPay" }, paid: { $sum: { $cond: [{ $eq: ["$entries.status", "paid"] }, "$entries.netPay", 0] } }, paidCount: { $sum: { $cond: [{ $eq: ["$entries.status", "paid"] }, 1, 0] } } } }
    ]),
    StaffLeave.aggregate([
      { $match: { school: schoolObjectId, startDate: { $lt: until }, endDate: { $gte: from } } },
      { $group: { _id: "$status", count: { $sum: 1 } } }
    ]),
    ClassModel.find({ school: schoolId, status: "active", ...(selectedSession ? { academicSession: selectedSession } : {}) })
      .select("name section academicSession").sort({ academicSession: -1, name: 1 }).lean()
  ]);

  const attendance = { present: 0, absent: 0, late: 0, excused: 0 };
  attendanceRows.forEach((row) => { if (Object.prototype.hasOwnProperty.call(attendance, row._id)) attendance[row._id] = row.count; });
  const attendanceDenominator = attendance.present + attendance.absent + attendance.late;
  const attendanceRate = attendanceDenominator ? round(((attendance.present + attendance.late) / attendanceDenominator) * 100) : 0;
  const academic = resultRows[0] || { average: 0, resultCount: 0, studentsAssessed: 0 };
  const fees = invoiceRows[0] || { count: 0, billed: 0, collected: 0, outstanding: 0 };
  const payroll = payrollRows[0] || { entries: 0, gross: 0, net: 0, paid: 0, paidCount: 0 };
  const leave = { pending: 0, approved: 0, rejected: 0, cancelled: 0 };
  leaveRows.forEach((row) => { if (Object.prototype.hasOwnProperty.call(leave, row._id)) leave[row._id] = row.count; });
  const feeCollectionRate = fees.billed > 0 ? round((fees.collected / fees.billed) * 100) : 0;
  return {
    studentCount, classCount, teacherCount, staffCount, sessions: sessions.map((item) => item.name),
    attendance, attendanceRate, attendanceDenominator, academic: { ...academic, average: round(academic.average) },
    gradeRows, fees: { ...fees, collectionRate: feeCollectionRate }, paymentRows,
    payroll: { ...payroll, gross: round(payroll.gross), net: round(payroll.net), paid: round(payroll.paid) },
    leave, classRows
  };
};

router.get(["/admin/analytics", "/admin/analytics/export.csv"], protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    const today = todayKey();
    const defaultFrom = today.slice(0, 8) + "01";
    const fromKey = isDateKey(req.query.from) ? req.query.from : defaultFrom;
    const toKey = isDateKey(req.query.to) ? req.query.to : today;
    if (fromKey > toKey) return res.status(400).send("The report start date must be on or before the end date.");
    const sessionOptions = (await AcademicSession.find({ school: req.user.school }).select("name").sort({ name: -1 }).lean()).map((item) => item.name);
    const selectedSession = clean(req.query.session);
    if (selectedSession && !sessionOptions.includes(selectedSession)) return res.status(400).send("Choose a valid academic session.");
    const report = await buildReport(req.user.school, fromKey, toKey, selectedSession);
    if (req.path.endsWith(".csv")) {
      const rows = [
        ["Section", "Metric", "Value", "Notes"],
        ["Report", "School", req.school.name, ""],
        ["Report", "From", fromKey, ""],
        ["Report", "To", toKey, ""],
        ["Report", "Academic session", selectedSession || "All sessions", ""],
        ["School", "Active students", report.studentCount, ""],
        ["School", "Active classes", report.classCount, ""],
        ["School", "Active teachers", report.teacherCount, ""],
        ["School", "Active non-teaching staff", report.staffCount, ""],
        ["Attendance", "Attendance rate (%)", report.attendanceRate, "Present + late divided by present + absent + late; excused excluded"],
        ...Object.entries(report.attendance).map(([key, value]) => ["Attendance", key, value, "Saved attendance records in selected date range"]),
        ["Academics", "Published result average (%)", report.academic.average, "Results updated in date range"],
        ["Academics", "Result records", report.academic.resultCount, ""],
        ["Academics", "Students assessed", report.academic.studentsAssessed, "Unique students"],
        ...report.gradeRows.map((row) => ["Grade distribution", row._id || "Unspecified", row.count, "Average: " + round(row.average) + "%"]),
        ["Fees", "Invoices", report.fees.count, ""],
        ["Fees", "Billed (NGN)", round(report.fees.billed), ""],
        ["Fees", "Collected (NGN)", round(report.fees.collected), ""],
        ["Fees", "Outstanding (NGN)", round(report.fees.outstanding), ""],
        ...report.paymentRows.map((row) => ["Payment methods", row._id, round(row.amount), row.count + " payment(s)"]),
        ["Payroll", "Employees in payroll", report.payroll.entries, ""],
        ["Payroll", "Gross payroll (NGN)", report.payroll.gross, ""],
        ["Payroll", "Net payroll (NGN)", report.payroll.net, ""],
        ["Payroll", "Paid salaries (NGN)", report.payroll.paid, report.payroll.paidCount + " payment(s)"],
        ...Object.entries(report.leave).map(([key, value]) => ["Staff leave", key, value, "Requests overlapping selected period"]),
      ];
      const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="eduvera-school-analytics-' + fromKey + '-to-' + toKey + '.csv"');
      return res.send("\uFEFF" + csv);
    }
    return res.render("admin/analytics/index", {
      title: "School Analytics — Eduvera", user: req.user, school: req.school,
      report, fromKey, toKey, selectedSession, sessions: sessionOptions.filter(Boolean).sort().reverse(), money
    });
  } catch (error) {
    console.error("SCHOOL ANALYTICS ERROR:", error);
    return res.status(500).send("Unable to generate school analytics.");
  }
});

module.exports = router;
