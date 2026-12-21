const express = require("express");
const mongoose = require("mongoose");

const User = require("../models/User");
const School = require("../models/School");
const RoleChangeLog = require("../models/RoleChangeLog");
const { SCHOOL_ROLES, ROLE_LABELS } = require("../config/roles");
const { protect, requireRole } = require("../middleware/auth");

const router = express.Router();

const loadSchoolUsers = async (schoolId) =>
  User.find({
    school: schoolId,
    role: { $nin: ["student", "parent"] }
  })
    .select("firstName lastName email role isActive createdAt")
    .sort({ role: 1, firstName: 1, lastName: 1 })
    .lean();

router.get("/roles", protect, requireRole("school_super_admin"), async (req, res) => {
  try {
    const [users, school, roleLogs] = await Promise.all([
      loadSchoolUsers(req.user.school),
      School.findById(req.user.school).select("name").lean(),
      RoleChangeLog.find({ school: req.user.school })
        .sort({ changedAt: -1 })
        .limit(25)
        .populate("changedBy", "firstName lastName")
        .populate("targetUser", "firstName lastName email")
        .lean()
    ]);
    return res.render("admin/role-management", {
      title: "Role Management — Eduvera",
      user: req.user,
      school,
      users,
      roleLogs,
      roles: SCHOOL_ROLES,
      roleLabels: ROLE_LABELS,
      error: null,
      saved: req.query.saved === "1"
    });
  } catch (error) {
    console.error("ROLE MANAGEMENT LOAD ERROR:", error?.name || "Error");
    return res.status(500).send("Unable to load school role management.");
  }
});

router.post("/roles/:userId", protect, requireRole("school_super_admin"), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.userId)) {
      return res.status(404).send("School user not found.");
    }

    const nextRole = String(req.body.role || "").trim();

    const target = await User.findOne({
      _id: req.params.userId,
      school: req.user.school
    }).select("firstName lastName email role isActive");

    if (!target) return res.status(404).send("School user not found.");

    const isUnchangedLegacyStaff = target.role === "staff" && nextRole === "staff";
    if (!SCHOOL_ROLES.includes(nextRole) && !isUnchangedLegacyStaff) {
      return res.status(400).send("Choose a valid school role.");
    }

    if (
      (target.role === "student" || target.role === "parent" ||
       nextRole === "student" || nextRole === "parent") &&
      target.role !== nextRole
    ) {
      return res.status(409).send("Student and parent portal roles are managed through their linked school records and cannot be changed here.");
    }

    if (
      String(target._id) === String(req.user._id) &&
      target.role === "school_super_admin" &&
      nextRole !== "school_super_admin"
    ) {
      return res.status(409).send("You cannot remove your own School Super Admin role. Ask another authorised owner to make this change.");
    }

    if (target.role === "school_super_admin" && nextRole !== "school_super_admin") {
      const ownerCount = await User.countDocuments({
        school: req.user.school,
        role: "school_super_admin",
        isActive: true
      });

      if (ownerCount <= 1) {
        return res.status(409).send("A school must have at least one active Super Admin. Assign another owner before changing this role.");
      }
    }

    const previousRole = target.role;
    const auditEntry = await RoleChangeLog.create({
      school: req.user.school,
      changedBy: req.user._id,
      targetUser: target._id,
      previousRole,
      newRole: nextRole
    });

    try {
      target.role = nextRole;
      await target.save();
    } catch (saveError) {
      await RoleChangeLog.deleteOne({ _id: auditEntry._id, school: req.user.school }).catch(() => {});
      throw saveError;
    }

    return res.redirect("/admin/roles?saved=1");
  } catch (error) {
    console.error("ROLE MANAGEMENT UPDATE ERROR:", error?.name || "Error");
    if (error.code === 11000) return res.status(409).send("This role change conflicts with an existing account.");
    return res.status(500).send("Unable to update this user's role.");
  }
});

module.exports = router;
