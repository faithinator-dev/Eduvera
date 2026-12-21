const express = require("express");
const ClassSubject = require("../models/ClassSubject");
const { protect, requireRole } = require("../middleware/auth");

const router = express.Router();

router.get(
  "/student-portal",
  protect,
  requireRole("student"),
  (req, res) => res.redirect("/student/dashboard")
);

router.get(
  "/parent-portal",
  protect,
  requireRole("parent"),
  (req, res) => res.redirect("/parent/dashboard")
);

router.get(
  "/staff",
  protect,
  requireRole("teacher", "sub_teacher", "bursar", "librarian", "staff"),
  async (req, res) => {
    switch (req.user.role) {
      case "teacher":
        return res.redirect("/teacher/dashboard");
      case "bursar":
        return res.redirect("/admin/finance");
      case "librarian":
        return res.redirect("/admin/library");
      case "sub_teacher": {
        try {
          const assignments = await ClassSubject.find({
            school: req.user.school,
            teacher: req.user._id,
            status: "active"
          })
            .populate("class", "name section code academicSession")
            .populate("subject", "name code")
            .sort({ academicSession: -1 })
            .lean();

          return res.render("staff/sub-teacher", {
            title: "Sub-teacher Workspace — Eduvera",
            user: req.user,
            school: req.school || res.locals.school || null,
            assignments
          });
        } catch (error) {
          console.error("SUB-TEACHER PORTAL ERROR:", error?.name || "Error");
          return res.status(500).send("Unable to load your assigned teaching workspace.");
        }
      }
      default:
        return res.redirect("/staff/dashboard");
    }
  }
);

router.get(
  "/admin",
  protect,
  requireRole("school_admin"),
  (req, res) => res.redirect("/admin/dashboard")
);

module.exports = router;
