const express = require("express");
const Student = require("../models/Student");
const School = require("../models/School");
const { protect, requireRole } = require("../middleware/auth");

const router = express.Router();

// ======================================================
// LOAD SCHOOL
// ======================================================

const loadSchool = async (req, res, next) => {
  try {
    const school = await School.findById(req.user.schoolId).lean();

    if (!school) {
      return res.status(404).send("School not found.");
    }

    req.school = school;

    next();
  } catch (error) {
    console.error("Load school error:", error);
    res.status(500).send("Unable to load school.");
  }
};

// ======================================================
// STUDENTS LIST
// GET /admin/students
// ======================================================

router.get(
  "/students",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const students = await Student.find({
        school: req.user.schoolId,
      })
        .sort({ createdAt: -1 })
        .lean();

      res.render("admin/students/index", {
        title: "Students — Eduvera",
        user: req.user,
        school: req.school,
        students,
        created: req.query.created === "1",
        deleted: req.query.deleted === "1",
      });
    } catch (error) {
      console.error("Students list error:", error);

      res.status(500).send("Unable to load students.");
    }
  },
);

// ======================================================
// NEW STUDENT PAGE
// GET /admin/students/new
// ======================================================

router.get(
  "/students/new",
  protect,
  requireRole("school_admin"),
  loadSchool,
  (req, res) => {
    res.render("admin/students/new", {
      title: "Add Student — Eduvera",
      user: req.user,
      school: req.school,
      student: {},
    });
  },
);

// ======================================================
// CREATE STUDENT
// POST /admin/students
// ======================================================

router.post(
  "/students",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const {
        admissionNumber,
        firstName,
        middleName,
        lastName,
        dateOfBirth,
        gender,
        phone,
        email,
        address,
        className,
        section,
        academicSession,
        admissionDate,
        parentName,
        parentPhone,
        parentEmail,
        photo,
        status,
      } = req.body;

      // ------------------------------------------
      // REQUIRED FIELDS
      // ------------------------------------------

      if (!admissionNumber || !firstName || !lastName) {
        return res.status(400).render("admin/students/new", {
          title: "Add Student — Eduvera",
          user: req.user,
          school: req.school,
          student: req.body,
          error: "Admission number, first name and last name are required.",
        });
      }

      // ------------------------------------------
      // CHECK DUPLICATE ADMISSION NUMBER
      // ------------------------------------------

      const existingStudent = await Student.findOne({
        school: req.user.schoolId,
        admissionNumber: admissionNumber.trim().toUpperCase(),
      });

      if (existingStudent) {
        return res.status(400).render("admin/students/new", {
          title: "Add Student — Eduvera",
          user: req.user,
          school: req.school,
          student: req.body,
          error: "A student with this admission number already exists.",
        });
      }

      // ------------------------------------------
      // CREATE STUDENT
      // ------------------------------------------

      await Student.create({
        school: req.user.schoolId,

        admissionNumber,
        firstName,
        middleName,
        lastName,

        dateOfBirth: dateOfBirth || undefined,

        gender,

        phone,
        email,
        address,

        className,
        section,
        academicSession,

        admissionDate: admissionDate || undefined,

        parentName,
        parentPhone,
        parentEmail,

        photo,

        status: status || "active",
      });

      // ------------------------------------------
      // REDIRECT
      // ------------------------------------------

      res.redirect("/admin/students?created=1");
    } catch (error) {
      console.error("Create student error:", error);

      res.status(500).render("admin/students/new", {
        title: "Add Student — Eduvera",
        user: req.user,
        school: req.school,
        student: req.body,
        error: "Unable to create student.",
      });
    }
  },
);

// ======================================================
// VIEW STUDENT
// GET /admin/students/:id
// ======================================================

router.get(
  "/students/:id",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const student = await Student.findOne({
        _id: req.params.id,
        school: req.user.schoolId,
      });

      if (!student) {
        return res.status(404).send("Student not found.");
      }

      // Convert with virtuals included
      const studentData = student.toObject({
        virtuals: true,
      });

      res.render("admin/students/view", {
        title: `${studentData.fullName} — Eduvera`,
        user: req.user,
        school: req.school,
        student: studentData,
      });
    } catch (error) {
      console.error("View student error:", error);

      res.status(500).send("Unable to load student.");
    }
  },
);

// ======================================================
// EDIT STUDENT PAGE
// GET /admin/students/:id/edit
// ======================================================

router.get(
  "/students/:id/edit",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const student = await Student.findOne({
        _id: req.params.id,
        school: req.user.schoolId,
      });

      if (!student) {
        return res.status(404).send("Student not found.");
      }

      const studentData = student.toObject({
        virtuals: true,
      });

      res.render("admin/students/edit", {
        title: "Edit Student — Eduvera",
        user: req.user,
        school: req.school,
        student: studentData,
      });
    } catch (error) {
      console.error("Edit student page error:", error);

      res.status(500).send("Unable to load student.");
    }
  },
);

// ======================================================
// UPDATE STUDENT
// POST /admin/students/:id
// ======================================================

router.post(
  "/students/:id",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const {
        admissionNumber,
        firstName,
        middleName,
        lastName,
        dateOfBirth,
        gender,
        phone,
        email,
        address,
        className,
        section,
        academicSession,
        admissionDate,
        parentName,
        parentPhone,
        parentEmail,
        photo,
        status,
      } = req.body;

      // ------------------------------------------
      // REQUIRED FIELDS
      // ------------------------------------------

      if (!admissionNumber || !firstName || !lastName) {
        const existingStudent = await Student.findOne({
          _id: req.params.id,
          school: req.user.schoolId,
        });

        if (!existingStudent) {
          return res.status(404).send("Student not found.");
        }

        const studentData = existingStudent.toObject({
          virtuals: true,
        });

        return res.status(400).render("admin/students/edit", {
          title: "Edit Student — Eduvera",
          user: req.user,
          school: req.school,
          student: {
            ...studentData,
            ...req.body,
          },
          error: "Admission number, first name and last name are required.",
        });
      }

      // ------------------------------------------
      // CHECK DUPLICATE ADMISSION NUMBER
      // ------------------------------------------

      const duplicateStudent = await Student.findOne({
        school: req.user.schoolId,
        admissionNumber: admissionNumber.trim().toUpperCase(),
        _id: {
          $ne: req.params.id,
        },
      });

      if (duplicateStudent) {
        const existingStudent = await Student.findOne({
          _id: req.params.id,
          school: req.user.schoolId,
        });

        if (!existingStudent) {
          return res.status(404).send("Student not found.");
        }

        const studentData = existingStudent.toObject({
          virtuals: true,
        });

        return res.status(400).render("admin/students/edit", {
          title: "Edit Student — Eduvera",
          user: req.user,
          school: req.school,
          student: {
            ...studentData,
            ...req.body,
          },
          error: "Another student already uses this admission number.",
        });
      }

      // ------------------------------------------
      // UPDATE
      // ------------------------------------------

      const student = await Student.findOneAndUpdate(
        {
          _id: req.params.id,
          school: req.user.schoolId,
        },
        {
          admissionNumber,
          firstName,
          middleName,
          lastName,

          dateOfBirth: dateOfBirth || undefined,

          gender,

          phone,
          email,
          address,

          className,
          section,
          academicSession,

          admissionDate: admissionDate || undefined,

          parentName,
          parentPhone,
          parentEmail,

          photo,

          status: status || "active",
        },
        {
          new: true,
          runValidators: true,
        },
      );

      if (!student) {
        return res.status(404).send("Student not found.");
      }

      res.redirect(`/admin/students/${student._id}`);
    } catch (error) {
      console.error("Update student error:", error);

      res.status(500).send("Unable to update student.");
    }
  },
);

// ======================================================
// DELETE STUDENT
// POST /admin/students/:id/delete
// ======================================================

router.post(
  "/students/:id/delete",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const student = await Student.findOneAndDelete({
        _id: req.params.id,
        school: req.user.schoolId,
      });

      if (!student) {
        return res.status(404).send("Student not found.");
      }

      res.redirect("/admin/students?deleted=1");
    } catch (error) {
      console.error("Delete student error:", error);

      res.status(500).send("Unable to delete student.");
    }
  },
);

// ======================================================
// EXPORT
// ======================================================

module.exports = router;
