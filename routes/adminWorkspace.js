const express = require("express");
const mongoose = require("mongoose");

const User = require("../models/User");
const School = require("../models/School");
const AcademicSession = require("../models/AcademicSession");
const ClassModel = require("../models/Class");
const Student = require("../models/Student");
const StudentPromotion = require("../models/StudentPromotion");
const AttendanceRecord = require("../models/AttendanceRecord");
const Examination = require("../models/Examination");
const { protect, requireRole } = require("../middleware/auth");
const { buildHistoricalClassGroups } = require("../utils/academicHistory");

const router = express.Router();
const clean = (value) => String(value ?? "").trim();
const isValidObjectId = (value) => mongoose.isValidObjectId(value);
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.get(
  "/profile",
  protect,
  requireRole("school_admin"),
  async (req, res) => {
    try {
      const school = await School.findById(req.user.school).select("name");
      if (!school) return res.status(404).send("School not found.");

      return res.render("admin/profile", {
        title: "My Profile — Eduvera",
        user: req.user,
        school,
        error: null,
        saved: req.query.saved === "1",
      });
    } catch (error) {
      console.error("ADMIN PROFILE LOAD ERROR:", error?.name || "Error");
      return res.status(500).send("Unable to load your profile.");
    }
  },
);

router.post(
  "/profile",
  protect,
  requireRole("school_admin"),
  async (req, res) => {
    const renderError = async (message, status = 400) => {
      const school = await School.findById(req.user.school).select("name");
      return res.status(status).render("admin/profile", {
        title: "My Profile — Eduvera",
        user: req.user,
        school,
        error: message,
        saved: false,
      });
    };

    try {
      const firstName = clean(req.body.firstName);
      const lastName = clean(req.body.lastName);
      const email = clean(req.body.email).toLowerCase();
      const phone = clean(req.body.phone);

      if (!firstName || !lastName || !email) {
        return renderError("First name, last name and email are required.");
      }
      if (!emailPattern.test(email) || email.length > 254) {
        return renderError("Enter a valid email address.");
      }
      if (firstName.length > 80 || lastName.length > 80 || phone.length > 30) {
        return renderError("One or more profile fields are too long.");
      }

      // The login flow scopes users by the resolved school subdomain.
      // Email addresses therefore only need to be unique inside each school.
      const duplicate = await User.findOne({
        school: req.user.school,
        email,
        _id: { $ne: req.user._id },
      }).select("_id");
      if (duplicate) {
        return renderError("Another account in this school already uses that email.", 409);
      }

      const user = await User.findOne({
        _id: req.user._id,
        school: req.user.school,
        role: { $in: ["school_admin", "school_super_admin"] },
      }).select("firstName lastName email phone role school");
      if (!user) return res.status(404).send("Administrator account not found.");

      user.firstName = firstName;
      user.lastName = lastName;
      user.email = email;
      user.phone = phone;
      await user.save();

      return res.redirect("/admin/profile?saved=1");
    } catch (error) {
      console.error("ADMIN PROFILE UPDATE ERROR:", error?.name || "Error");
      if (error.code === 11000) {
        return renderError("Another account in this school already uses that email.", 409);
      }
      return renderError("Unable to save your profile right now.", 500);
    }
  },
);

router.get(
  "/history",
  protect,
  requireRole("school_admin"),
  async (req, res) => {
    try {
      const school = await School.findById(req.user.school);
      if (!school) return res.status(404).send("School not found.");

      const sessions = await AcademicSession.find({
        school: req.user.school,
      }).sort({ startDate: -1 }).lean();

      const requestedSessionId = clean(req.query.sessionId);
      let selectedSession = null;

      if (requestedSessionId) {
        if (!isValidObjectId(requestedSessionId)) {
          return res.status(400).send("Invalid academic session.");
        }
        selectedSession = sessions.find(
          (session) => session._id.toString() === requestedSessionId,
        );
        if (!selectedSession) return res.status(404).send("Academic session not found.");
      } else {
        selectedSession =
          sessions.find((session) => session.name === school.academicSession?.name) ||
          sessions.find((session) => session.status === "active") ||
          sessions[0] ||
          null;
      }

      if (!selectedSession) {
        return res.render("admin/history/index", {
          title: "Academic History — Eduvera",
          user: req.user,
          school,
          sessions,
          selectedSession: null,
          classGroups: [],
          attendanceSummary: { present: 0, absent: 0, late: 0, excused: 0, total: 0 },
          examinations: [],
          historicalStudentCount: 0,
        });
      }

      const schoolId = new mongoose.Types.ObjectId(String(req.user.school));
      const [
        classes,
        currentStudents,
        promotions,
        attendanceRows,
        examinations,
      ] = await Promise.all([
        ClassModel.find({
          school: req.user.school,
          academicSession: selectedSession.name,
        }).sort({ name: 1, section: 1 }).lean(),

        Student.find({
          school: req.user.school,
          academicSession: selectedSession.name,
        })
          .populate({
            path: "class",
            match: { school: req.user.school, academicSession: selectedSession.name },
            select: "name section academicSession",
          })
          .sort({ lastName: 1, firstName: 1 })
          .lean(),

        StudentPromotion.find({
          school: req.user.school,
          fromSession: selectedSession.name,
        })
          .populate({
            path: "student",
            match: { school: req.user.school },
            select: "firstName lastName admissionNumber status",
          })
          .populate({
            path: "fromClass",
            match: { school: req.user.school },
            select: "name section",
          })
          .sort({ promotedAt: 1 })
          .lean(),

        AttendanceRecord.aggregate([
          {
            $match: {
              school: schoolId,
              academicSession: selectedSession.name,
            },
          },
          { $group: { _id: "$status", count: { $sum: 1 } } },
        ]),

        Examination.find({
          school: req.user.school,
          academicSession: selectedSession.name,
        })
          .populate({
            path: "class",
            match: { school: req.user.school },
            select: "name section",
          })
          .sort({ startDate: 1, name: 1 })
          .lean(),
      ]);

      const classGroups = buildHistoricalClassGroups({
        classes,
        currentStudents,
        promotions: promotions.filter((promotion) => promotion.student),
      });
      const attendanceSummary = attendanceRows.reduce(
        (summary, row) => {
          if (Object.prototype.hasOwnProperty.call(summary, row._id)) {
            summary[row._id] = row.count;
            summary.total += row.count;
          }
          return summary;
        },
        { present: 0, absent: 0, late: 0, excused: 0, total: 0 },
      );
      const historicalStudentCount = classGroups.reduce(
        (total, group) => total + group.students.length,
        0,
      );

      return res.render("admin/history/index", {
        title: "Academic History — Eduvera",
        user: req.user,
        school,
        sessions,
        selectedSession,
        classGroups,
        attendanceSummary,
        examinations,
        historicalStudentCount,
      });
    } catch (error) {
      console.error("ACADEMIC HISTORY LOAD ERROR:", error?.name || "Error");
      return res.status(500).send("Unable to load academic history.");
    }
  },
);

module.exports = router;
