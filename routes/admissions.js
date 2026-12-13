const express = require("express");
const crypto = require("crypto");
const AdmissionApplication = require("../models/AdmissionApplication");
const Student = require("../models/Student");
const ClassModel = require("../models/Class");
const AcademicSession = require("../models/AcademicSession");
const School = require("../models/School");
const { protect, requireRole } = require("../middleware/auth");
const { PLAN_FEATURES, normalizeFeatureIds } = require("../config/subscriptionFeatures");
const { createRateLimiter } = require("../middleware/rateLimit");

const admissionSubmissionRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: "Too many application submissions from this connection. Please wait 15 minutes before trying again."
});

const admissionTrackingRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Too many application lookups. Please wait 15 minutes before trying again."
});

const router = express.Router();
const clean = (value) => String(value ?? "").trim();
const emailValid = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const makeTrackingCode = () => "EDU-" + crypto.randomBytes(16).toString("hex").toUpperCase();
const admissionsEnabled = school => {
  const sub = school?.subscription || {};
  if (sub.status !== "active" || !sub.periodEnd || new Date(sub.periodEnd) <= new Date()) return false;
  const features = sub.plan === "custom" ? normalizeFeatureIds(sub.featureIds) : (PLAN_FEATURES[sub.plan] || []);
  return features.includes("admissions");
};

const loadSchool = async (req, res, next) => {
  try {
    if (!req.user?.school) return res.status(401).send("School information is missing.");
    const school = await School.findById(req.user.school);
    if (!school) return res.status(404).send("School not found.");
    req.school = school;
    return next();
  } catch (error) {
    console.error("ADMISSIONS SCHOOL:", error);
    return res.status(500).send("Unable to load school information.");
  }
};

router.get("/admissions/apply", async (req, res) => {
  try {
    const schoolId = clean(req.query.school);
    if (!schoolId) return res.status(400).send("The school application link is incomplete.");
    const school = await School.findById(schoolId).select("name subscription");
    if (!school) return res.status(404).send("School not found.");
    if (!admissionsEnabled(school)) return res.status(403).send("This school is not currently accepting applications through Eduvera.");
    const sessions = await AcademicSession.find({ school: schoolId, status: { $in: ["active", "planned"] } }).select("name").sort({ startDate: 1 }).lean();
    return res.render("admissions/apply", { title: "Apply to " + school.name, school, sessions, error: null, formData: {} });
  } catch (error) {
    console.error("PUBLIC ADMISSION FORM:", error);
    return res.status(500).send("Unable to open the application form.");
  }
});

router.post("/admissions/apply", admissionSubmissionRateLimit, async (req, res) => {
  let school;
  try {
    const schoolId = clean(req.body.school);
    school = await School.findById(schoolId).select("name subscription");
    if (!school) return res.status(404).send("School not found.");
    if (!admissionsEnabled(school)) return res.status(403).send("This school is not currently accepting applications through Eduvera.");
    const sessions = await AcademicSession.find({ school: schoolId, status: { $in: ["active", "planned"] } }).select("name").sort({ startDate: 1 }).lean();
    const formData = req.body;
    const required = ["firstName", "lastName", "dateOfBirth", "gender", "guardianName", "guardianPhone", "guardianEmail", "academicSession"];
    const birthDate = new Date(clean(formData.dateOfBirth) + "T00:00:00.000Z");
    const validBirthDate = !Number.isNaN(birthDate.getTime()) && birthDate.toISOString().slice(0, 10) === clean(formData.dateOfBirth) && birthDate <= new Date();
    if (required.some((key) => !clean(formData[key])) || !validBirthDate || !emailValid(clean(formData.guardianEmail))) {
      return res.status(400).render("admissions/apply", { title: "Apply to " + school.name, school, sessions, error: "Complete all required fields and enter a valid guardian email address.", formData });
    }
    const session = await AcademicSession.findOne({ school: schoolId, name: clean(formData.academicSession), status: { $in: ["active", "planned"] } }).select("_id name").lean();
    if (!session) return res.status(400).render("admissions/apply", { title: "Apply to " + school.name, school, sessions, error: "Choose a valid academic session.", formData });
    const trackingCode = makeTrackingCode();
    await AdmissionApplication.create({
      school: schoolId, trackingCode,
      firstName: clean(formData.firstName), middleName: clean(formData.middleName), lastName: clean(formData.lastName),
      dateOfBirth: new Date(formData.dateOfBirth), gender: clean(formData.gender),
      requestedClass: clean(formData.requestedClass), academicSession: session.name,
      guardianName: clean(formData.guardianName), guardianPhone: clean(formData.guardianPhone),
      guardianEmail: clean(formData.guardianEmail).toLowerCase(), relationship: clean(formData.relationship) || "Parent / guardian",
      previousSchool: clean(formData.previousSchool), applicantNote: clean(formData.applicantNote),
      status: "pending"
    });
    return res.render("admissions/submitted", { title: "Application received", school, trackingCode });
  } catch (error) {
    console.error("SUBMIT ADMISSION:", error);
    if (school) {
      const sessions = await AcademicSession.find({ school: school._id, status: { $in: ["active", "planned"] } }).select("name").sort({ startDate: 1 }).lean();
      return res.status(400).render("admissions/apply", { title: "Apply to " + school.name, school, sessions, error: error.code === 11000 ? "Please submit again." : "The application could not be saved. Check the details and try again.", formData: req.body });
    }
    return res.status(400).send("The application could not be submitted.");
  }
});

router.get("/admissions/track", (req, res) => res.render("admissions/track", { title: "Track application", result: null, error: null, trackingCode: "", guardianEmail: "" }));
router.post("/admissions/track", admissionTrackingRateLimit, async (req, res) => {
  const trackingCode = clean(req.body.trackingCode).toUpperCase();
  const guardianEmail = clean(req.body.guardianEmail).toLowerCase();
  try {
    const application = await AdmissionApplication.findOne({ trackingCode, guardianEmail }).select("firstName lastName status academicSession requestedClass decisionNote admissionNumber createdAt updatedAt").lean();
    if (!application) return res.status(404).render("admissions/track", { title: "Track application", result: null, error: "No application matched those details. Check the tracking code and guardian email.", trackingCode, guardianEmail });
    return res.render("admissions/track", { title: "Track application", result: application, error: null, trackingCode, guardianEmail });
  } catch (error) {
    console.error("TRACK ADMISSION:", error);
    return res.status(500).send("Unable to check the application right now.");
  }
});

router.get("/admin/admissions", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    const status = ["pending", "reviewing", "approved", "rejected"].includes(clean(req.query.status)) ? clean(req.query.status) : "";
    const filter = { school: req.user.school, ...(status ? { status } : {}) };
    const [applications, sessions, classes, counts] = await Promise.all([
      AdmissionApplication.find(filter).sort({ createdAt: -1 }).limit(300).lean(),
      AcademicSession.find({ school: req.user.school }).select("name status").sort({ startDate: -1 }).lean(),
      ClassModel.find({ school: req.user.school, status: "active" }).select("name section academicSession capacity").sort({ academicSession: -1, name: 1 }).lean(),
      AdmissionApplication.aggregate([{ $match: { school: req.user.school } }, { $group: { _id: "$status", count: { $sum: 1 } } }])
    ]);
    const summary = { pending: 0, reviewing: 0, approved: 0, rejected: 0 };
    counts.forEach((item) => { summary[item._id] = item.count; });
    return res.render("admin/admissions/index", { title: "Admissions — Eduvera", user: req.user, school: req.school, applications, sessions, classes, summary, selectedStatus: status, notice: clean(req.query.notice) });
  } catch (error) {
    console.error("ADMIN ADMISSIONS:", error);
    return res.status(500).send("Unable to load admissions.");
  }
});

router.post("/admin/admissions/:id/review", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    const updated = await AdmissionApplication.findOneAndUpdate(
      { _id: req.params.id, school: req.user.school, status: "pending" },
      { $set: { status: "reviewing", reviewedBy: req.user._id, reviewedAt: new Date() } },
      { new: true }
    );
    if (!updated) return res.status(409).send("This application is no longer pending.");
    return res.redirect("/admin/admissions?notice=reviewing");
  } catch (error) {
    console.error("REVIEW ADMISSION:", error);
    return res.status(500).send("Unable to update application.");
  }
});

router.post("/admin/admissions/:id/decision", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  let application;
  try {
    const decision = clean(req.body.decision);
    const decisionNote = clean(req.body.decisionNote).slice(0, 1000);
    if (!["approved", "rejected"].includes(decision)) return res.status(400).send("Choose approve or reject.");
    if (decision === "rejected" && !decisionNote) return res.status(400).send("A reason is required when rejecting an application.");
    application = await AdmissionApplication.findOne({ _id: req.params.id, school: req.user.school, status: { $in: ["pending", "reviewing"] } });
    if (!application) return res.status(409).send("This application has already received a decision.");
    if (decision === "rejected") {
      application.status = "rejected";
      application.decisionNote = decisionNote;
      application.decidedBy = req.user._id;
      application.decidedAt = new Date();
      await application.save();
      return res.redirect("/admin/admissions?notice=rejected");
    }
    const classId = clean(req.body.classId);
    let selectedClass = null;
    if (classId) {
      selectedClass = await ClassModel.findOne({ _id: classId, school: req.user.school, status: "active", academicSession: application.academicSession });
      if (!selectedClass) return res.status(400).send("Choose an active class in the applicant's academic session.");
      const enrolled = await Student.countDocuments({ school: req.user.school, class: selectedClass._id, status: "active" });
      if (enrolled >= selectedClass.capacity) return res.status(409).send("The selected class has reached its configured capacity.");
    }
    const admissionNumber = "ADM-" + new Date().getFullYear() + "-" + application._id.toString().slice(-6).toUpperCase();
    const existing = await Student.findOne({ school: req.user.school, admissionNumber }).select("_id");
    if (existing) return res.status(409).send("An admission record with this generated number already exists. Contact support.");
    const student = await Student.create({
      school: req.user.school, admissionNumber,
      firstName: application.firstName, middleName: application.middleName, lastName: application.lastName,
      dateOfBirth: application.dateOfBirth, gender: application.gender,
      class: selectedClass?._id || null,
      className: selectedClass ? (selectedClass.section ? selectedClass.name + " " + selectedClass.section : selectedClass.name) : "",
      section: selectedClass?.section || "", academicSession: application.academicSession,
      admissionDate: new Date(), parentName: application.guardianName, parentPhone: application.guardianPhone,
      parentEmail: application.guardianEmail, status: "active"
    });
    application.status = "approved";
    application.student = student._id;
    application.admissionNumber = admissionNumber;
    application.decisionNote = decisionNote;
    application.decidedBy = req.user._id;
    application.decidedAt = new Date();
    await application.save();
    return res.redirect("/admin/admissions?notice=approved");
  } catch (error) {
    console.error("DECIDE ADMISSION:", error);
    if (error.code === 11000) return res.status(409).send("A duplicate admission record was detected. No second student should be created.");
    return res.status(500).send("Unable to complete the admission decision.");
  }
});

module.exports = router;
