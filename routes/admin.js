const express = require("express");

const User = require("../models/User");
const School = require("../models/School");
const Student = require("../models/Student");

const { protect, requireRole } = require("../middleware/auth");

const router = express.Router();

/* =========================================================
   ADMIN DASHBOARD
========================================================= */

router.get(
  "/dashboard",
  protect,
  requireRole("school_admin"),
  async (req, res) => {
    try {
      /* -------------------------------------------------
               req.user is already the real User document
               because middleware/auth.js loads it.
            ------------------------------------------------- */

      const user = req.user;

      if (!user) {
        return res.status(401).send("User account not found.");
      }

      /* -------------------------------------------------
               Load school using the User document
            ------------------------------------------------- */

      const school = await School.findById(user.school);

      if (!school) {
        return res.status(404).send("School account not found.");
      }

      /* -------------------------------------------------
               Get school statistics
            ------------------------------------------------- */

      const [totalUsers, totalTeachers, totalStudents, totalParents] = await Promise.all([
        User.countDocuments({
          school: user.school,
        }),

        User.countDocuments({
          school: user.school,

          role: "teacher",
        }),

        Student.countDocuments({
          school: user.school,
        }),

        User.countDocuments({
          school: user.school,

          role: "parent",
        }),
      ]);

      const stats = {
        totalUsers,
        totalTeachers,
        totalStudents,
        totalParents,
      };

      /* -------------------------------------------------
               Render dashboard
            ------------------------------------------------- */

      res.render("admin/dashboard", {
        title: "Dashboard — Eduvera",

        user,

        school,

        stats,
      });
    } catch (error) {
      console.error("ADMIN DASHBOARD ERROR:", error);

      res.status(500).send(`Unable to load dashboard: ${error.message}`);
    }
  },
);

module.exports = router;
