const express = require("express");

const School = require("../models/School");
const ClassModel = require("../models/Class");
const ClassSubject = require("../models/ClassSubject");
const TeacherProfile = require("../models/TeacherProfile");

const { protect, requireRole } = require("../middleware/auth");

const router = express.Router();

router.get(
  "/dashboard",
  protect,
  requireRole("teacher"),
  async (req, res) => {
    try {
      const [school, profile, classes, subjectAssignments] = await Promise.all([
        School.findById(req.user.school),

        TeacherProfile.findOne({
          school: req.user.school,
          user: req.user._id,
        }).lean(),

        ClassModel.find({
          school: req.user.school,
          classTeacher: req.user._id,
        })
          .select("name section code academicSession status")
          .sort({ academicSession: -1, name: 1 })
          .lean(),

        ClassSubject.find({
          school: req.user.school,
          teacher: req.user._id,
          status: "active",
        })
          .populate("class", "name section code academicSession")
          .populate("subject", "name code")
          .sort({ academicSession: -1 })
          .lean(),
      ]);

      if (!school) {
        return res.status(404).send("Your school account could not be found.");
      }

      return res.render("teacher/dashboard", {
        title: "Teacher Portal — Eduvera",
        user: req.user,
        school,
        profile,
        classes,
        subjectAssignments,
      });
    } catch (error) {
      console.error("TEACHER DASHBOARD ERROR:", error);
      return res.status(500).send("Unable to load your teacher dashboard.");
    }
  },
);

module.exports = router;
