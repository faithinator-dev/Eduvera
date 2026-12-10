const express = require("express");

const Student = require("../models/Student");
const AssessmentResult = require("../models/AssessmentResult");
const FeeInvoice = require("../models/FeeInvoice");
const School = require("../models/School");
const ClassModel = require("../models/Class");

const { protect, requireRole } = require("../middleware/auth");

const router = express.Router();

const loadSchool = async (req, res, next) => {
  try {
    if (!req.user || !req.user.school) {
      return res.status(401).send("User school information is missing.");
    }

    const school = await School.findById(req.user.school);

    if (!school) {
      return res.status(404).send("School not found.");
    }

    req.school = school;

    next();
  } catch (error) {
    console.error("LOAD SCHOOL ERROR:", error);

    res.status(500).send(`Unable to load school: ${error.message}`);
  }
};

const getClasses = async (schoolId) => {
  return ClassModel.find({
    school: schoolId,
  }).sort({
    name: 1,
    section: 1,
    academicSession: -1,
  });
};

/* =========================================================
   STUDENT LIST
========================================================= */

router.get(
  "/students",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const students = await Student.find({
        school: req.user.school,
      })
        .populate("class", "name section code academicSession")
        .sort({
          createdAt: -1,
        });

      res.render("admin/students/index", {
        title: "Students — Eduvera",

        user: req.user,

        school: req.school,

        students,

        created: req.query.created === "1",

        deleted: req.query.deleted === "1",
      });
    } catch (error) {
      console.error("STUDENTS LIST ERROR:", error);

      res.status(500).send(`Unable to load students: ${error.message}`);
    }
  },
);

/* =========================================================
   NEW STUDENT
========================================================= */

router.get(
  "/students/new",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const classes = await getClasses(req.user.school);

      res.render("admin/students/new", {
        title: "Add Student — Eduvera",

        user: req.user,

        school: req.school,

        classes,

        formData: {},

        error: null,
      });
    } catch (error) {
      console.error("NEW STUDENT PAGE ERROR:", error);

      res.status(500).send(`Unable to load student form: ${error.message}`);
    }
  },
);

/* =========================================================
   CREATE STUDENT
========================================================= */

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
        classId,
        academicSession,
        admissionDate,
        parentName,
        parentPhone,
        parentEmail,
        photo,
        status,
      } = req.body;

      if (!admissionNumber || !firstName || !lastName) {
        const classes = await getClasses(req.user.school);

        return res.status(400).render("admin/students/new", {
          title: "Add Student — Eduvera",

          user: req.user,

          school: req.school,

          classes,

          formData: req.body,

          error: "Admission number, first name and last name are required.",
        });
      }

      const normalizedAdmission = admissionNumber.trim().toUpperCase();

      const existingStudent = await Student.findOne({
        school: req.user.school,

        admissionNumber: normalizedAdmission,
      });

      if (existingStudent) {
        const classes = await getClasses(req.user.school);

        return res.status(400).render("admin/students/new", {
          title: "Add Student — Eduvera",

          user: req.user,

          school: req.school,

          classes,

          formData: req.body,

          error: "A student with this admission number already exists.",
        });
      }

      let selectedClass = null;

      if (classId) {
        selectedClass = await ClassModel.findOne({
          _id: classId,

          school: req.user.school,
        });

        if (!selectedClass) {
          const classes = await getClasses(req.user.school);

          return res.status(400).render("admin/students/new", {
            title: "Add Student — Eduvera",

            user: req.user,

            school: req.school,

            classes,

            formData: req.body,

            error: "Selected class does not belong to this school.",
          });
        }
      }

      const classLabel = selectedClass
        ? selectedClass.section
          ? `${selectedClass.name} ${selectedClass.section}`
          : selectedClass.name
        : "";

      await Student.create({
        school: req.user.school,

        admissionNumber: normalizedAdmission,

        firstName,
        middleName,
        lastName,

        dateOfBirth: dateOfBirth || undefined,

        gender,

        phone,
        email,
        address,

        class: selectedClass ? selectedClass._id : null,

        className: classLabel,

        section: selectedClass ? selectedClass.section : "",

        academicSession:
          academicSession ||
          (selectedClass
            ? selectedClass.academicSession
            : req.school.academicSession?.name),

        admissionDate: admissionDate || undefined,

        parentName,
        parentPhone,
        parentEmail,

        photo,

        status: status || "active",
      });

      res.redirect("/admin/students?created=1");
    } catch (error) {
      console.error("CREATE STUDENT ERROR:", error);

      const classes = await getClasses(req.user.school);

      res.status(500).render("admin/students/new", {
        title: "Add Student — Eduvera",

        user: req.user,

        school: req.school,

        classes,

        formData: req.body,

        error: error.message,
      });
    }
  },
);

/* =========================================================
   VIEW STUDENT
========================================================= */

router.get(
  "/students/:id",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const student = await Student.findOne({
        _id: req.params.id,

        school: req.user.school,
      }).populate(
        "class",
        "name section code academicSession classTeacher capacity",
      );

      if (!student) {
        return res.status(404).send("Student not found.");
      }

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
      console.error("VIEW STUDENT ERROR:", error);

      res.status(500).send(`Unable to load student: ${error.message}`);
    }
  },
);

/* =========================================================
   EDIT STUDENT PAGE
========================================================= */

router.get(
  "/students/:id/edit",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const [student, classes] = await Promise.all([
        Student.findOne({
          _id: req.params.id,

          school: req.user.school,
        }).lean(),

        getClasses(req.user.school),
      ]);

      if (!student) {
        return res.status(404).send("Student not found.");
      }

      res.render("admin/students/edit", {
        title: "Edit Student — Eduvera",

        user: req.user,

        school: req.school,

        student,

        classes,

        error: null,
      });
    } catch (error) {
      console.error("EDIT STUDENT PAGE ERROR:", error);

      res.status(500).send(`Unable to load student: ${error.message}`);
    }
  },
);

/* =========================================================
   UPDATE STUDENT
========================================================= */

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
        classId,
        academicSession,
        admissionDate,
        parentName,
        parentPhone,
        parentEmail,
        photo,
        status,
      } = req.body;

      if (!admissionNumber || !firstName || !lastName) {
        return res
          .status(400)
          .send("Admission number, first name and last name are required.");
      }

      const normalizedAdmission = admissionNumber.trim().toUpperCase();

      const duplicateStudent = await Student.findOne({
        school: req.user.school,

        admissionNumber: normalizedAdmission,

        _id: {
          $ne: req.params.id,
        },
      });

      if (duplicateStudent) {
        return res
          .status(400)
          .send("Another student already uses this admission number.");
      }

      let selectedClass = null;

      if (classId) {
        selectedClass = await ClassModel.findOne({
          _id: classId,

          school: req.user.school,
        });

        if (!selectedClass) {
          return res
            .status(400)
            .send("Selected class does not belong to this school.");
        }
      }

      const classLabel = selectedClass
        ? selectedClass.section
          ? `${selectedClass.name} ${selectedClass.section}`
          : selectedClass.name
        : "";

      const student = await Student.findOneAndUpdate(
        {
          _id: req.params.id,

          school: req.user.school,
        },
        {
          admissionNumber: normalizedAdmission,

          firstName,
          middleName,
          lastName,

          dateOfBirth: dateOfBirth || undefined,

          gender,

          phone,
          email,
          address,

          class: selectedClass ? selectedClass._id : null,

          className: classLabel,

          section: selectedClass ? selectedClass.section : "",

          academicSession:
            academicSession ||
            (selectedClass
              ? selectedClass.academicSession
              : req.school.academicSession?.name),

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
      console.error("UPDATE STUDENT ERROR:", error);

      res.status(500).send(`Unable to update student: ${error.message}`);
    }
  },
);

/* =========================================================
   DELETE STUDENT
========================================================= */

router.post(
  "/students/:id/delete",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const student = await Student.findOne({
        _id: req.params.id,
        school: req.user.school,
      });

      if (!student) {
        return res.status(404).send("Student not found.");
      }

      const assessmentCount = await AssessmentResult.countDocuments({
        school: req.user.school,
        student: student._id,
      });

      if (assessmentCount > 0) {
        return res.status(409).send(
          "This student has " + assessmentCount +
          " saved assessment result(s). Keep the historical record and change the student's status to inactive or withdrawn instead of deleting it.",
        );
      }

      const invoiceCount = await FeeInvoice.countDocuments({
        school: req.user.school,
        student: student._id,
      });

      if (invoiceCount > 0) {
        return res.status(409).send(
          "This student has " + invoiceCount +
          " financial invoice record(s). Keep the financial history and change the student's status to inactive, withdrawn or transferred instead of deleting it.",
        );
      }

      await student.deleteOne();
      return res.redirect("/admin/students?deleted=1");
    } catch (error) {
      console.error("DELETE STUDENT ERROR:", error);

      res.status(500).send(`Unable to delete student: ${error.message}`);
    }
  },
);

module.exports = router;
