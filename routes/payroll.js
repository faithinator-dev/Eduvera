const express = require("express");
const mongoose = require("mongoose");
const School = require("../models/School");
const User = require("../models/User");
const StaffProfile = require("../models/StaffProfile");
const TeacherProfile = require("../models/TeacherProfile");
const StaffSalary = require("../models/StaffSalary");
const PayrollRun = require("../models/PayrollRun");
const { protect, requireRole } = require("../middleware/auth");

const router = express.Router();
const clean = (value) => String(value ?? "").trim();
const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const formatMoney = (value) => Number(value || 0).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const methods = ["bank_transfer", "cash", "cheque", "other"];

const loadSchool = async (req, res, next) => {
  try {
    const school = await School.findById(req.user.school);
    if (!school) return res.status(404).send("School not found.");
    req.school = school;
    return next();
  } catch (error) {
    console.error("PAYROLL SCHOOL:", error);
    return res.status(500).send("Unable to load school information.");
  }
};

const parseLines = (names, amounts) => {
  const nameList = Array.isArray(names) ? names : names ? [names] : [];
  const amountList = Array.isArray(amounts) ? amounts : amounts !== undefined ? [amounts] : [];
  if (nameList.length !== amountList.length || nameList.length > 10) return null;
  const lines = [];
  for (let i = 0; i < nameList.length; i += 1) {
    const name = clean(nameList[i]).slice(0, 80);
    const raw = clean(amountList[i]);
    if (!name && !raw) continue;
    const amount = Number(raw);
    if (!name || !raw || !Number.isFinite(amount) || amount < 0 || amount > 100000000) return null;
    lines.push({ name, amount: roundMoney(amount) });
  }
  return lines;
};

const loadPeople = async (schoolId) => {
  const [people, staffProfiles, teacherProfiles, salaries] = await Promise.all([
    User.find({ school: schoolId, role: { $in: ["teacher", "sub_teacher", "bursar", "librarian", "staff"] }, isActive: true })
      .select("firstName lastName email role").sort({ firstName: 1, lastName: 1 }).lean(),
    StaffProfile.find({ school: schoolId }).lean(),
    TeacherProfile.find({ school: schoolId }).lean(),
    StaffSalary.find({ school: schoolId }).lean()
  ]);
  const profileMap = new Map();
  staffProfiles.forEach((p) => profileMap.set(String(p.user), p));
  teacherProfiles.forEach((p) => profileMap.set(String(p.user), p));
  const salaryMap = new Map(salaries.map((p) => [String(p.user), p]));
  return people.map((person) => ({
    ...person,
    profile: profileMap.get(String(person._id)) || null,
    salary: salaryMap.get(String(person._id)) || null
  }));
};

router.get("/admin/payroll", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    const [people, runs] = await Promise.all([
      loadPeople(req.user.school),
      PayrollRun.find({ school: req.user.school }).sort({ year: -1, month: -1 }).limit(24).lean()
    ]);
    let selectedRun = null;
    if (req.query.run && mongoose.isValidObjectId(req.query.run)) {
      selectedRun = await PayrollRun.findOne({ _id: req.query.run, school: req.user.school })
        .populate("entries.paidBy", "firstName lastName").lean();
    }
    return res.render("admin/payroll/index", {
      title: "Payroll & Salaries — Eduvera", user: req.user, school: req.school,
      people, runs, selectedRun, formatMoney, notice: clean(req.query.notice)
    });
  } catch (error) {
    console.error("PAYROLL DASHBOARD:", error);
    return res.status(500).send("Unable to load payroll.");
  }
});

router.post("/admin/payroll/salary/:userId", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.userId)) return res.status(404).send("Employee not found.");
    const employee = await User.findOne({
      _id: req.params.userId, school: req.user.school, role: { $in: ["teacher", "sub_teacher", "bursar", "librarian", "staff"] }, isActive: true
    }).select("_id");
    if (!employee) return res.status(404).send("Active employee not found in this school.");
    const baseSalary = Number(req.body.baseSalary);
    const allowances = parseLines(req.body.allowanceName, req.body.allowanceAmount);
    const deductions = parseLines(req.body.deductionName, req.body.deductionAmount);
    if (!clean(req.body.baseSalary) || !Number.isFinite(baseSalary) || baseSalary <= 0 || baseSalary > 100000000 || !allowances || !deductions) {
      return res.status(400).send("Enter a valid positive base salary and valid allowance/deduction rows.");
    }
    await StaffSalary.findOneAndUpdate(
      { school: req.user.school, user: employee._id },
      { $set: { baseSalary: roundMoney(baseSalary), allowances, deductions, notes: clean(req.body.notes).slice(0, 500), updatedBy: req.user._id } },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );
    return res.redirect("/admin/payroll?notice=salary-saved");
  } catch (error) {
    console.error("SAVE STAFF SALARY:", error);
    return res.status(error.code === 11000 ? 409 : 500).send("Unable to save this salary structure.");
  }
});

router.post("/admin/payroll/runs", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    const year = Number(req.body.year);
    const month = Number(req.body.month);
    if (!Number.isInteger(year) || year < 2000 || year > 2200 || !Number.isInteger(month) || month < 1 || month > 12) {
      return res.status(400).send("Choose a valid payroll month and year.");
    }
    const existing = await PayrollRun.findOne({ school: req.user.school, year, month }).select("_id");
    if (existing) return res.status(409).send("A payroll run already exists for that month. Open the existing run instead.");
    const people = await loadPeople(req.user.school);
    const eligible = people.filter((person) => person.salary && person.salary.baseSalary > 0);
    if (!eligible.length) return res.status(409).send("Set at least one employee salary before generating payroll.");
    const entries = eligible.map((person) => {
      const allowances = (person.salary.allowances || []).map((line) => ({ name: line.name, amount: line.amount }));
      const deductions = (person.salary.deductions || []).map((line) => ({ name: line.name, amount: line.amount }));
      const grossPay = roundMoney(person.salary.baseSalary + allowances.reduce((sum, line) => sum + line.amount, 0));
      const totalDeductions = roundMoney(deductions.reduce((sum, line) => sum + line.amount, 0));
      if (totalDeductions > grossPay) {
        const invalidPayroll = new Error("Deductions cannot exceed gross pay for " + person.firstName + " " + person.lastName + ".");
        invalidPayroll.statusCode = 400;
        throw invalidPayroll;
      }
      return {
        user: person._id,
        employeeName: [person.firstName, person.lastName].join(" "),
        role: person.role,
        employeeId: person.profile?.employeeId || "",
        department: person.profile?.department || (person.role === "teacher" ? "Teaching" : ""),
        designation: person.profile?.designation || (person.role === "teacher" ? "Teacher" : ""),
        baseSalary: person.salary.baseSalary,
        allowances, deductions, grossPay, totalDeductions,
        netPay: roundMoney(Math.max(0, grossPay - totalDeductions))
      };
    });
    const periodLabel = new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-NG", { month: "long", year: "numeric", timeZone: "UTC" });
    const run = await PayrollRun.create({ school: req.user.school, year, month, periodLabel, entries, createdBy: req.user._id });
    return res.redirect("/admin/payroll?run=" + run._id + "&notice=run-created");
  } catch (error) {
    console.error("CREATE PAYROLL RUN:", error);
    return res.status(error.statusCode || (error.code === 11000 ? 409 : 500)).send(error.statusCode ? error.message : error.code === 11000 ? "A payroll run already exists for that month." : "Unable to generate payroll.");
  }
});

router.post("/admin/payroll/runs/:runId/entries/:entryId/pay", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.runId) || !mongoose.isValidObjectId(req.params.entryId)) return res.status(404).send("Payroll entry not found.");
    const method = clean(req.body.paymentMethod);
    const reference = clean(req.body.paymentReference).slice(0, 100);
    if (!methods.includes(method)) return res.status(400).send("Choose a valid payment method.");
    const run = await PayrollRun.findOne({ _id: req.params.runId, school: req.user.school });
    if (!run) return res.status(404).send("Payroll run not found.");
    const entry = run.entries.id(req.params.entryId);
    if (!entry) return res.status(404).send("Payroll entry not found.");
    if (entry.status === "paid") return res.status(409).send("This salary has already been marked as paid.");
    entry.status = "paid";
    entry.paidAt = new Date();
    entry.paidBy = req.user._id;
    entry.paymentMethod = method;
    entry.paymentReference = reference;
    await run.save();
    return res.redirect("/admin/payroll?run=" + run._id + "&notice=payment-recorded");
  } catch (error) {
    console.error("RECORD PAYROLL PAYMENT:", error);
    return res.status(500).send("Unable to record this salary payment.");
  }
});

/* Employees can only view payslips belonging to their own account. */
router.get(["/staff/payslips", "/teacher/payslips"], protect, requireRole("staff", "teacher"), loadSchool, async (req, res) => {
  try {
    const runs = await PayrollRun.find({
      school: req.user.school, "entries.user": req.user._id
    }).sort({ year: -1, month: -1 }).lean();
    const payslips = runs.map((run) => ({
      run,
      entry: run.entries.find((item) => String(item.user) === String(req.user._id))
    })).filter((item) => item.entry);
    return res.render("staff/payslips", {
      title: "My Payslips — Eduvera", user: req.user, school: req.school, payslips, formatMoney
    });
  } catch (error) {
    console.error("EMPLOYEE PAYSLIPS:", error);
    return res.status(500).send("Unable to load your payslips.");
  }
});

module.exports = router;
