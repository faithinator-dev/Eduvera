const express = require("express");

const ClassModel = require("../models/Class");
const ClassSubject = require("../models/ClassSubject");
const Student = require("../models/Student");
const Examination = require("../models/Examination");
const FeeStructure = require("../models/FeeStructure");
const FeeInvoice = require("../models/FeeInvoice");
const User = require("../models/User");
const School = require("../models/School");
const TimetableEntry = require("../models/TimetableEntry");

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
    console.error("CLASS LOAD SCHOOL ERROR:", error);

    return res.status(500).send(`Unable to load school: ${error.message}`);
  }
};

const getTeachers = (schoolId) => {
  return User.find({
    school: schoolId,
    role: "teacher",
    isActive: true,
  })
    .select("firstName lastName email")
    .sort({
      firstName: 1,
      lastName: 1,
    });
};

/* =========================================================
   CLASS LIST
========================================================= */

router.get(
  "/classes",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const classes = await ClassModel.find({
        school: req.user.school,
      })
        .populate("classTeacher", "firstName lastName email")
        .sort({
          academicSession: -1,
          name: 1,
          section: 1,
        })
        .lean();

      const classIds = classes.map((item) => item._id);

      const counts = classIds.length
        ? await Student.aggregate([
            {
              $match: {
                school: req.user.school,

                class: {
                  $in: classIds,
                },

                status: "active",
              },
            },
            {
              $group: {
                _id: "$class",
                count: {
                  $sum: 1,
                },
              },
            },
          ])
        : [];

      const countMap = new Map(
        counts.map((item) => [item._id.toString(), item.count]),
      );

      const enrichedClasses = classes.map((item) => ({
        ...item,

        studentCount: countMap.get(item._id.toString()) || 0,
      }));

      res.render("admin/classes/index", {
        title: "Classes — Eduvera",

        user: req.user,

        school: req.school,

        classes: enrichedClasses,

        created: req.query.created === "1",

        updated: req.query.updated === "1",

        deleted: req.query.deleted === "1",
      });
    } catch (error) {
      console.error("CLASSES LIST ERROR:", error);

      res.status(500).send(`Unable to load classes: ${error.message}`);
    }
  },
);

/* =========================================================
   NEW CLASS PAGE
========================================================= */

router.get(
  "/classes/new",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const teachers = await getTeachers(req.user.school);

      res.render("admin/classes/new", {
        title: "Add Class — Eduvera",

        user: req.user,

        school: req.school,

        teachers,

        error: null,

        formData: {
          academicSession: req.school.academicSession?.name || "2026/2027",

          capacity: 40,

          status: "active",
        },
      });
    } catch (error) {
      console.error("NEW CLASS PAGE ERROR:", error);

      res.status(500).send(`Unable to load class form: ${error.message}`);
    }
  },
);

/* =========================================================
   CREATE CLASS
========================================================= */

router.post(
  "/classes",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const {
        name,
        code,
        section,
        academicSession,
        classTeacher,
        capacity,
        status,
      } = req.body;

      if (!name || !code || !academicSession) {
        const teachers = await getTeachers(req.user.school);

        return res.status(400).render("admin/classes/new", {
          title: "Add Class — Eduvera",

          user: req.user,

          school: req.school,

          teachers,

          formData: req.body,

          error: "Class name, class code and academic session are required.",
        });
      }

      const normalizedCode = code.trim().toUpperCase();

      const existingClass = await ClassModel.findOne({
        school: req.user.school,

        code: normalizedCode,
      });

      if (existingClass) {
        const teachers = await getTeachers(req.user.school);

        return res.status(400).render("admin/classes/new", {
          title: "Add Class — Eduvera",

          user: req.user,

          school: req.school,

          teachers,

          formData: req.body,

          error: "A class with this code already exists in this school.",
        });
      }

      let teacherId = null;

      if (classTeacher) {
        const teacher = await User.findOne({
          _id: classTeacher,

          school: req.user.school,

          role: "teacher",

          isActive: true,
        });

        if (!teacher) {
          const teachers = await getTeachers(req.user.school);

          return res.status(400).render("admin/classes/new", {
            title: "Add Class — Eduvera",

            user: req.user,

            school: req.school,

            teachers,

            formData: req.body,

            error:
              "Selected class teacher is not a valid active teacher in this school.",
          });
        }

        teacherId = teacher._id;
      }

      const classDoc = await ClassModel.create({
        school: req.user.school,

        name: name.trim(),

        code: normalizedCode,

        section: section?.trim() || "",

        academicSession: academicSession.trim(),

        classTeacher: teacherId,

        capacity: Number(capacity) > 0 ? Number(capacity) : 40,

        status: status || "active",
      });

      res.redirect(`/admin/classes/${classDoc._id}`);
    } catch (error) {
      console.error("CREATE CLASS ERROR:", error);

      const teachers = await getTeachers(req.user.school);

      res.status(500).render("admin/classes/new", {
        title: "Add Class — Eduvera",

        user: req.user,

        school: req.school,

        teachers,

        formData: req.body,

        error:
          error.code === 11000
            ? "A class with this code already exists in this school."
            : error.message,
      });
    }
  },
);

/* =========================================================
   VIEW CLASS
========================================================= */

router.get(
  "/classes/:id",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const classDoc = await ClassModel.findOne({
        _id: req.params.id,

        school: req.user.school,
      }).populate("classTeacher", "firstName lastName email phone");

      if (!classDoc) {
        return res.status(404).send("Class not found.");
      }

      const [students, classSubjects] = await Promise.all([
        Student.find({
          school: req.user.school,
          class: classDoc._id,
        })
          .sort({
            firstName: 1,
            lastName: 1,
          })
          .lean(),

        ClassSubject.find({
          school: req.user.school,
          class: classDoc._id,
        })
          .populate("subject", "name code category status")
          .populate("teacher", "firstName lastName email")
          .sort({ academicSession: -1, createdAt: -1 })
          .lean(),
      ]);

      const activeStudentCount = students.filter(
        (student) => student.status === "active",
      ).length;

      res.render("admin/classes/view", {
        title: `${classDoc.name}${classDoc.section ? ` ${classDoc.section}` : ""} — Eduvera`,

        user: req.user,

        school: req.school,

        classDoc,

        students,

        classSubjects,

        activeStudentCount,

        updated: req.query.updated === "1",
      });
    } catch (error) {
      console.error("VIEW CLASS ERROR:", error);

      res.status(500).send(`Unable to load class: ${error.message}`);
    }
  },
);

/* =========================================================
   EDIT CLASS PAGE
========================================================= */

router.get(
  "/classes/:id/edit",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const [classDoc, teachers] = await Promise.all([
        ClassModel.findOne({
          _id: req.params.id,

          school: req.user.school,
        }).lean(),

        getTeachers(req.user.school),
      ]);

      if (!classDoc) {
        return res.status(404).send("Class not found.");
      }

      res.render("admin/classes/edit", {
        title: "Edit Class — Eduvera",

        user: req.user,

        school: req.school,

        classDoc,

        teachers,

        error: null,
      });
    } catch (error) {
      console.error("EDIT CLASS PAGE ERROR:", error);

      res.status(500).send(`Unable to load class: ${error.message}`);
    }
  },
);

/* =========================================================
   UPDATE CLASS
========================================================= */

router.post(
  "/classes/:id",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const {
        name,
        code,
        section,
        academicSession,
        classTeacher,
        capacity,
        status,
      } = req.body;

      if (!name || !code || !academicSession) {
        return res
          .status(400)
          .send("Class name, class code and academic session are required.");
      }

      const normalizedCode = code.trim().toUpperCase();

      const duplicateClass = await ClassModel.findOne({
        school: req.user.school,

        code: normalizedCode,

        _id: {
          $ne: req.params.id,
        },
      });

      if (duplicateClass) {
        return res
          .status(400)
          .send("Another class already uses this class code.");
      }

      const currentClass = await ClassModel.findOne({
        _id: req.params.id,
        school: req.user.school,
      }).select("academicSession status");

      if (!currentClass) {
        return res.status(404).send("Class not found.");
      }

      const hasTimetableEntries = await TimetableEntry.exists({
        school: req.user.school,
        class: currentClass._id,
      });

      if (
        hasTimetableEntries &&
        currentClass.academicSession !== academicSession.trim()
      ) {
        return res.status(409).send(
          "This class has timetable entries. Remove or archive its lessons before changing the academic session.",
        );
      }

      if (status === "inactive") {
        const scheduled = await TimetableEntry.exists({
          school: req.user.school,
          class: req.params.id,
          academicSession: currentClass.academicSession,
        });
        if (scheduled) {
          return res.status(409).send(
            "This class has timetable lessons in the current academic session. Remove or reschedule those lessons before deactivating the class.",
          );
        }
      }

      let teacherId = null;

      if (classTeacher) {
        const teacher = await User.findOne({
          _id: classTeacher,

          school: req.user.school,

          role: "teacher",

          isActive: true,
        });

        if (!teacher) {
          return res.status(400).send("Selected class teacher is invalid.");
        }

        teacherId = teacher._id;
      }

      const updatedClass = await ClassModel.findOneAndUpdate(
        {
          _id: req.params.id,

          school: req.user.school,
        },
        {
          name: name.trim(),

          code: normalizedCode,

          section: section?.trim() || "",

          academicSession: academicSession.trim(),

          classTeacher: teacherId,

          capacity: Number(capacity) > 0 ? Number(capacity) : 40,

          status: status || "active",
        },
        {
          new: true,

          runValidators: true,
        },
      );

      if (!updatedClass) {
        return res.status(404).send("Class not found.");
      }

      await Student.updateMany(
        {
          school: req.user.school,

          class: updatedClass._id,
        },
        {
          $set: {
            className: updatedClass.section
              ? `${updatedClass.name} ${updatedClass.section}`
              : updatedClass.name,
          },
        },
      );

      res.redirect(`/admin/classes/${updatedClass._id}?updated=1`);
    } catch (error) {
      console.error("UPDATE CLASS ERROR:", error);

      res.status(500).send(`Unable to update class: ${error.message}`);
    }
  },
);

/* =========================================================
   DELETE CLASS
========================================================= */

router.post(
  "/classes/:id/delete",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const studentCount = await Student.countDocuments({
        school: req.user.school,

        class: req.params.id,
      });

      if (studentCount > 0) {
        return res
          .status(400)
          .send(
            `This class cannot be deleted because it has ${studentCount} student${studentCount === 1 ? "" : "s"}. Reassign the students first.`,
          );
      }

      const examinationCount = await Examination.countDocuments({
        school: req.user.school,
        class: req.params.id,
      });

      if (examinationCount > 0) {
        return res.status(400).send(
          "This class has " + examinationCount +
          " examination record(s). Keep the class for academic history instead of deleting it.",
        );
      }

      const feeStructureCount = await FeeStructure.countDocuments({
        school: req.user.school,
        class: req.params.id,
      });
      const feeInvoiceCount = await FeeInvoice.countDocuments({
        school: req.user.school,
        class: req.params.id,
      });

      if (feeStructureCount > 0 || feeInvoiceCount > 0) {
        return res.status(409).send(
          "This class has financial records (" + feeStructureCount +
          " fee structure(s), " + feeInvoiceCount +
          " invoice(s)). Keep the class for billing history instead of deleting it.",
        );
      }

      const subjectAssignmentCount = await ClassSubject.countDocuments({
        school: req.user.school,
        class: req.params.id,
      });

      if (subjectAssignmentCount > 0) {
        return res.status(400).send(
          `This class cannot be deleted because it has ${subjectAssignmentCount} subject allocation(s). Remove its subject allocations first.`,
        );
      }

      const deletedClass = await ClassModel.findOneAndDelete({
        _id: req.params.id,

        school: req.user.school,
      });

      if (!deletedClass) {
        return res.status(404).send("Class not found.");
      }

      res.redirect("/admin/classes?deleted=1");
    } catch (error) {
      console.error("DELETE CLASS ERROR:", error);

      res.status(500).send(`Unable to delete class: ${error.message}`);
    }
  },
);

/* =========================================================
   ATTACH OLD STUDENTS USING LEGACY className
========================================================= */

router.post(
  "/classes/:id/attach-legacy",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const classDoc = await ClassModel.findOne({
        _id: req.params.id,

        school: req.user.school,
      });

      if (!classDoc) {
        return res.status(404).send("Class not found.");
      }

      const displayName = classDoc.section
        ? `${classDoc.name} ${classDoc.section}`
        : classDoc.name;

      const result = await Student.updateMany(
        {
          school: req.user.school,

          class: null,

          className: {
            $in: [classDoc.name, displayName],
          },
        },
        {
          $set: {
            class: classDoc._id,

            className: displayName,
          },
        },
      );

      res.redirect(`/admin/classes/${classDoc._id}?updated=1`);
    } catch (error) {
      console.error("ATTACH LEGACY STUDENTS ERROR:", error);

      res.status(500).send(`Unable to attach old students: ${error.message}`);
    }
  },
);

module.exports = router;
