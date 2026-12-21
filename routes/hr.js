const express = require("express");
const User = require("../models/User");
const School = require("../models/School");
const TeacherProfile = require("../models/TeacherProfile");
const StaffProfile = require("../models/StaffProfile");
const StaffLeave = require("../models/StaffLeave");
const { protect, requireRole } = require("../middleware/auth");

const router = express.Router();
const clean = (value) => String(value || "").trim();
const employmentTypes = ["full_time", "part_time", "contract"];
const leaveTypes = ["annual", "sick", "maternity", "paternity", "compassionate", "study", "unpaid", "other"];

const loadSchool = async (req, res, next) => {
  try {
    const school = await School.findById(req.user.school);
    if (!school) return res.status(404).send("School not found.");
    req.school = school;
    next();
  } catch (error) {
    console.error("HR LOAD SCHOOL:", error);
    return res.status(500).send("Unable to load school information.");
  }
};

const renderLeavePage = async (req, res, notice = "", error = "", status = 200) => {
  const leaves = await StaffLeave.find({ school: req.user.school, user: req.user._id })
    .sort({ createdAt: -1 }).limit(50).lean();
  return res.status(status).render("staff/leave", {
    title: "My Leave — Eduvera", user: req.user, school: req.school,
    leaves, notice, error, leaveTypes
  });
};

/* ADMIN: STAFF DIRECTORY, NEW NON-TEACHING ACCOUNTS, AND LEAVE APPROVAL */
router.get("/admin/hr", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    const [people, teacherProfiles, staffProfiles, leaveRequests] = await Promise.all([
      User.find({ school: req.user.school, role: { $in: ["teacher", "sub_teacher", "bursar", "librarian", "staff"] } })
        .select("firstName lastName email phone role isActive createdAt").sort({ firstName: 1, lastName: 1 }).lean(),
      TeacherProfile.find({ school: req.user.school }).lean(),
      StaffProfile.find({ school: req.user.school }).lean(),
      StaffLeave.find({ school: req.user.school }).populate("user", "firstName lastName email role")
        .populate("decidedBy", "firstName lastName").sort({ createdAt: -1 }).limit(100).lean()
    ]);
    const profiles = new Map();
    teacherProfiles.forEach((p) => profiles.set(String(p.user), p));
    staffProfiles.forEach((p) => profiles.set(String(p.user), p));
    const staff = people.map((person) => ({ ...person, profile: profiles.get(String(person._id)) || null }));
    return res.render("admin/hr/index", {
      title: "Staff & HR — Eduvera", user: req.user, school: req.school, staff, leaveRequests,
      pendingCount: leaveRequests.filter((item) => item.status === "pending").length,
      created: req.query.created === "1", decision: req.query.decision || ""
    });
  } catch (error) {
    console.error("HR DASHBOARD:", error);
    return res.status(500).send("Unable to load staff management.");
  }
});

router.post("/admin/hr/staff", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  let createdUser = null;
  let createdRole = "staff";
  try {
    const firstName = clean(req.body.firstName);
    const lastName = clean(req.body.lastName);
    const email = clean(req.body.email).toLowerCase();
    const phone = clean(req.body.phone);
    const password = String(req.body.password || "");
    const employeeId = clean(req.body.employeeId).toUpperCase();
    const department = clean(req.body.department);
    const designation = clean(req.body.designation);
    const allowedStaffRoles = ["sub_teacher", "bursar", "librarian", "staff"];
    createdRole = allowedStaffRoles.includes(req.body.role) ? req.body.role : "staff";
    const employmentType = employmentTypes.includes(req.body.employmentType) ? req.body.employmentType : "full_time";
    const hireDate = req.body.hireDate ? new Date(req.body.hireDate) : null;
    const contractEndDate = req.body.contractEndDate ? new Date(req.body.contractEndDate) : null;

    if (!firstName || !lastName || !email || !department || !designation || password.length < 8) {
      return res.status(400).send("First name, last name, valid email, department, designation and an initial password of at least 8 characters are required.");
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).send("Enter a valid email address.");
    if ((hireDate && Number.isNaN(hireDate.getTime())) || (contractEndDate && Number.isNaN(contractEndDate.getTime()))) return res.status(400).send("Enter valid employment dates.");
    if (hireDate && contractEndDate && contractEndDate < hireDate) return res.status(400).send("Contract end date cannot be before the hire date.");
    if (await User.findOne({ school: req.user.school, email }).select("_id")) return res.status(409).send("This email is already used by an account in your school.");
    if (employeeId && await StaffProfile.findOne({ school: req.user.school, employeeId }).select("_id")) return res.status(409).send("This staff ID is already in use.");

    createdUser = await User.create({ school: req.user.school, firstName, lastName, email, phone, password, role: createdRole, isActive: true });
    await StaffProfile.create({ school: req.user.school, user: createdUser._id, employeeId, department, designation, employmentType, hireDate, contractEndDate });
    return res.redirect("/admin/hr?created=1");
  } catch (error) {
    if (createdUser) {
      await User.findOneAndDelete({ _id: createdUser._id, school: req.user.school, role: createdRole }).catch(() => {});
    }
    console.error("CREATE STAFF:", error);
    return res.status(error.code === 11000 ? 409 : 500).send(error.code === 11000 ? "This staff ID or account already exists." : "Unable to create staff account.");
  }
});

router.post("/admin/hr/leave/:id/decision", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    const status = clean(req.body.status);
    const decisionNote = clean(req.body.decisionNote);
    if (!["approved", "rejected"].includes(status)) return res.status(400).send("Choose approve or reject.");
    if (status === "rejected" && !decisionNote) return res.status(400).send("A reason is required when rejecting a leave request.");
    const leave = await StaffLeave.findOne({ _id: req.params.id, school: req.user.school, status: "pending" });
    if (!leave) return res.status(404).send("Pending leave request not found.");
    leave.status = status;
    leave.decisionNote = decisionNote;
    leave.decidedBy = req.user._id;
    leave.decidedAt = new Date();
    await leave.save();
    return res.redirect("/admin/hr?decision=" + status);
  } catch (error) {
    console.error("HR LEAVE DECISION:", error);
    return res.status(500).send("Unable to update this leave request.");
  }
});

/* STAFF AND TEACHER SELF-SERVICE LEAVE */
router.get(["/staff/leave", "/teacher/leave"], protect, requireRole("staff", "teacher"), loadSchool, async (req, res) => {
  try { return await renderLeavePage(req, res); }
  catch (error) { console.error("STAFF LEAVE PAGE:", error); return res.status(500).send("Unable to load leave records."); }
});

router.post(["/staff/leave", "/teacher/leave"], protect, requireRole("staff", "teacher"), loadSchool, async (req, res) => {
  try {
    const leaveType = clean(req.body.leaveType);
    const startDate = new Date(req.body.startDate);
    const endDate = new Date(req.body.endDate);
    const reason = clean(req.body.reason);
    if (!leaveTypes.includes(leaveType) || !req.body.startDate || !req.body.endDate || !reason) {
      return await renderLeavePage(req, res, "", "Complete all leave request fields.", 400);
    }
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate < startDate) {
      return await renderLeavePage(req, res, "", "The end date must be the same as or later than the start date.", 400);
    }
    if (startDate < new Date(new Date().setHours(0,0,0,0))) {
      return await renderLeavePage(req, res, "", "Leave requests must start today or in the future.", 400);
    }
    if (reason.length > 1000) return await renderLeavePage(req, res, "", "Your reason is too long.", 400);
    const overlap = await StaffLeave.exists({
      school: req.user.school, user: req.user._id, status: { $in: ["pending", "approved"] },
      startDate: { $lte: endDate }, endDate: { $gte: startDate }
    });
    if (overlap) return await renderLeavePage(req, res, "", "This request overlaps an existing pending or approved leave.", 409);
    await StaffLeave.create({ school: req.user.school, user: req.user._id, leaveType, startDate, endDate, reason });
    return await renderLeavePage(req, res, "Your leave request has been submitted.");
  } catch (error) {
    console.error("SUBMIT STAFF LEAVE:", error);
    return res.status(500).send("Unable to submit your leave request.");
  }
});

router.post(["/staff/leave/:id/cancel", "/teacher/leave/:id/cancel"], protect, requireRole("staff", "teacher"), loadSchool, async (req, res) => {
  try {
    const leave = await StaffLeave.findOne({ _id: req.params.id, school: req.user.school, user: req.user._id, status: "pending" });
    if (!leave) return res.status(404).send("Only your pending leave requests can be cancelled.");
    leave.status = "cancelled";
    await leave.save();
    return await renderLeavePage(req, res, "Leave request cancelled.");
  } catch (error) {
    console.error("CANCEL STAFF LEAVE:", error);
    return res.status(500).send("Unable to cancel this leave request.");
  }
});

/* NON-TEACHING STAFF WORKSPACE */
router.get("/staff/dashboard", protect, requireRole("staff"), loadSchool, async (req, res) => {
  try {
    const [profile, leaves] = await Promise.all([
      StaffProfile.findOne({ school: req.user.school, user: req.user._id }).lean(),
      StaffLeave.find({ school: req.user.school, user: req.user._id }).sort({ createdAt: -1 }).limit(5).lean()
    ]);
    return res.render("staff/dashboard", { title: "Staff Portal — Eduvera", user: req.user, school: req.school, profile, leaves });
  } catch (error) {
    console.error("STAFF DASHBOARD:", error);
    return res.status(500).send("Unable to load your staff workspace.");
  }
});

module.exports = router;
