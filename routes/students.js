const express = require("express");

const Student = require("../models/Student");
const AssessmentResult = require("../models/AssessmentResult");
const FeeInvoice = require("../models/FeeInvoice");
const User = require("../models/User");
const ParentStudent = require("../models/ParentStudent");
const Notification = require("../models/Notification");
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
      ).populate(
        "portalUser",
        "firstName lastName email isActive mustChangePassword",
      );

      if (!student) {
        return res.status(404).send("Student not found.");
      }

      const studentData = student.toObject({
        virtuals: true,
      });

      const parentLinks = await ParentStudent.find({
        school: req.user.school,
        student: student._id,
      })
        .populate("parent", "firstName lastName email isActive mustChangePassword")
        .sort({ createdAt: 1 })
        .lean();

      res.render("admin/students/view", {
        title: `${studentData.fullName} — Eduvera`,

        user: req.user,

        school: req.school,

        student: studentData,

        parentLinks,

        portalNotice: ["student", "parent"].includes(req.query.portal),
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

      if (student.portalUser && student.status !== "active") {
        await User.updateOne(
          { _id: student.portalUser, school: req.user.school, role: "student" },
          { $set: { isActive: false } },
        );
      }

      res.redirect(`/admin/students/${student._id}`);
    } catch (error) {
      console.error("UPDATE STUDENT ERROR:", error);

      res.status(500).send(`Unable to update student: ${error.message}`);
    }
  },
);

/* =========================================================
   STUDENT AND PARENT PORTAL ACCESS
========================================================= */

router.post(
  "/students/:id/portal-access",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const student = await Student.findOne({
        _id: req.params.id,
        school: req.user.school,
      });

      if (!student) return res.status(404).send("Student not found.");
      if (student.status !== "active") {
        return res.status(409).send("Portal access can only be provisioned for an active student.");
      }

      const type = clean(req.body.type);
      const email = clean(req.body.email).toLowerCase();

      if (!["student", "parent"].includes(type) || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).send("Choose a portal type and enter a valid email address.");
      }

      if (type === "student") {
        if (student.portalUser) {
          return res.status(409).send("This student already has a portal account. Use the account controls on this page.");
        }
      }

      const existingUser = await User.findOne({ email }).select("+password");
      if (existingUser && (
        existingUser.school.toString() !== req.user.school.toString() ||
        existingUser.role !== type
      )) {
        return res.status(409).send(
          "This email is already associated with another Eduvera account. Use a different email address or ask the account owner to contact the school.",
        );
      }

      const parentNameParts = clean(student.parentName).split(/\s+/).filter(Boolean);
      const accountFirstName = type === "student"
        ? student.firstName
        : clean(req.body.accountFirstName) || parentNameParts[0] || "Parent";
      const suppliedParentSurname = clean(req.body.accountLastName);
      const parentSurnameFromContact = parentNameParts.length > 1
        ? parentNameParts[parentNameParts.length - 1]
        : "";
      const accountLastName = type === "student"
        ? clean(student.lastName)
        : suppliedParentSurname || parentSurnameFromContact;

      let portalUser = existingUser;
      let newlyCreated = false;

      if (!portalUser) {
        if (type === "parent" && !accountLastName) {
          return res.status(400).send("Enter the parent's surname to create a parent account with the correct temporary password.");
        }

        const temporaryPassword = accountLastName.toLocaleLowerCase("en");
        if (!temporaryPassword) {
          return res.status(400).send("A surname is required to create the temporary portal password.");
        }

        portalUser = await User.create({
          school: req.user.school,
          firstName: accountFirstName,
          lastName: accountLastName,
          email,
          password: temporaryPassword,
          role: type,
          phone: type === "student" ? student.phone : student.parentPhone,
          isActive: true,
          mustChangePassword: true,
        });
        newlyCreated = true;
      } else if (!portalUser.isActive) {
        return res.status(409).send("This portal account is currently deactivated. Reactivate it from the account controls before linking it.");
      }

      if (type === "student") {
        const alreadyLinked = await Student.findOne({
          school: req.user.school,
          portalUser: portalUser._id,
          _id: { $ne: student._id },
        }).select("_id admissionNumber").lean();

        if (alreadyLinked) {
          return res.status(409).send("This student login is already linked to another student record.");
        }

        student.portalUser = portalUser._id;
        student.email = email;
        await student.save();

        if (newlyCreated) {
          await Notification.create({
            school: req.user.school,
            recipient: portalUser._id,
            sender: req.user._id,
            type: "account",
            title: "Your Eduvera student account is ready",
            body: "Your school has created your student portal account. Sign in with your registered email address. Your temporary password is your surname written entirely in lowercase. You must change it immediately after your first sign-in. Keep your password private.",
            link: "/account/password",
          });
        }

        return res.redirect("/admin/students/" + student._id + "?portal=student");
      }

      const relationship = clean(req.body.relationship).slice(0, 60) || "Parent / guardian";
      let link = await ParentStudent.findOne({
        school: req.user.school,
        parent: portalUser._id,
        student: student._id,
      });

      if (link && link.status === "active") {
        return res.status(409).send("This parent account is already linked to this student.");
      }

      if (link) {
        link.status = "active";
        link.relationship = relationship;
        link.grantedBy = req.user._id;
        link.revokedBy = null;
        link.revokedAt = null;
        await link.save();
      } else {
        await ParentStudent.create({
          school: req.user.school,
          parent: portalUser._id,
          student: student._id,
          relationship,
          status: "active",
          grantedBy: req.user._id,
        });
      }

      if (newlyCreated) {
        await Notification.create({
          school: req.user.school,
          recipient: portalUser._id,
          sender: req.user._id,
          type: "account",
          title: "Your Eduvera parent account is ready",
          body: "Your school has created your parent portal account. Sign in with your registered email address. Your temporary password is your surname written entirely in lowercase. You must change it immediately after your first sign-in. Keep your password private.",
          link: "/account/password",
        });
      } else {
        await Notification.create({
          school: req.user.school,
          recipient: portalUser._id,
          sender: req.user._id,
          type: "account",
          title: "A student has been linked to your parent portal",
          body: [student.firstName, student.middleName, student.lastName].filter(Boolean).join(" ") +
            " is now linked to your Eduvera parent account. Sign in to view this student's school information.",
          link: "/parent/dashboard",
        });
      }

      return res.redirect("/admin/students/" + student._id + "?portal=parent");
    } catch (error) {
      console.error("PROVISION PORTAL ACCESS ERROR:", error);
      if (error.code === 11000) {
        return res.status(409).send("This portal account link already exists.");
      }
      return res.status(500).send("Unable to create portal access.");
    }
  },
);

router.post(
  "/students/:id/portal-access/student/status",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const student = await Student.findOne({
        _id: req.params.id,
        school: req.user.school,
      });
      if (!student) return res.status(404).send("Student not found.");
      if (!student.portalUser) return res.status(404).send("Student portal account not found.");

      const action = clean(req.body.action);
      const isActive = action === "activate" ? true : action === "deactivate" ? false : null;
      if (isActive === null) return res.status(400).send("Choose a valid account action.");
      if (isActive && student.status !== "active") {
        return res.status(409).send("Reactivate the student record before enabling portal access.");
      }

      await User.updateOne(
        { _id: student.portalUser, school: req.user.school, role: "student" },
        { $set: { isActive } },
      );
      return res.redirect("/admin/students/" + student._id + "?portal=student");
    } catch (error) {
      console.error("STUDENT PORTAL STATUS ERROR:", error);
      return res.status(500).send("Unable to update student portal access.");
    }
  },
);

router.post(
  "/students/:id/portal-access/parents/:linkId/revoke",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const student = await Student.findOne({
        _id: req.params.id,
        school: req.user.school,
      });
      if (!student) return res.status(404).send("Student not found.");

      const link = await ParentStudent.findOne({
        _id: req.params.linkId,
        school: req.user.school,
        student: student._id,
      });
      if (!link) return res.status(404).send("Parent link not found.");

      link.status = "revoked";
      link.revokedBy = req.user._id;
      link.revokedAt = new Date();
      await link.save();

      return res.redirect("/admin/students/" + student._id + "?portal=parent");
    } catch (error) {
      console.error("REVOKE PARENT PORTAL LINK ERROR:", error);
      return res.status(500).send("Unable to revoke this parent link.");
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

      const portalLinkCount = await ParentStudent.countDocuments({
        school: req.user.school,
        student: student._id,
      });

      if (student.portalUser || portalLinkCount > 0) {
        return res.status(409).send(
          "This student has portal access accounts or parent-access history. Keep the student record and change the status to withdrawn or inactive instead of hard-deleting it.",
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
