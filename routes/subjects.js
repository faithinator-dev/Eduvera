const express = require("express");

const Subject = require("../models/Subject");
const ClassSubject = require("../models/ClassSubject");
const TimetableEntry = require("../models/TimetableEntry");
const ExaminationSubject = require("../models/ExaminationSubject");
const ClassModel = require("../models/Class");
const User = require("../models/User");
const School = require("../models/School");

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
    console.error("SUBJECT LOAD SCHOOL ERROR:", error);
    return res.status(500).send("Unable to load school information.");
  }
};

const getTeachers = (schoolId) =>
  User.find({
    school: schoolId,
    role: { $in: ["teacher", "sub_teacher"] },
    isActive: true,
  })
    .select("firstName lastName email")
    .sort({ firstName: 1, lastName: 1 });

const getActiveClasses = (schoolId) =>
  ClassModel.find({
    school: schoolId,
    status: "active",
  }).sort({
    name: 1,
    section: 1,
    academicSession: -1,
  });

const subjectPageData = (req, subject, extra = {}) => ({
  title: extra.title || `${subject.name} — Eduvera`,
  user: req.user,
  school: req.school,
  subject,
  ...extra,
});

const normalizeCode = (code) => String(code || "").trim().toUpperCase();

/* =========================================================
   SUBJECT CATALOGUE
========================================================= */

router.get(
  "/subjects",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const subjects = await Subject.find({
        school: req.user.school,
      })
        .sort({ name: 1 })
        .lean();

      const counts = subjects.length
        ? await ClassSubject.aggregate([
            {
              $match: {
                school: req.user.school,
                subject: { $in: subjects.map((item) => item._id) },
                status: "active",
              },
            },
            {
              $group: {
                _id: "$subject",
                assignments: { $sum: 1 },
              },
            },
          ])
        : [];

      const countMap = new Map(
        counts.map((item) => [item._id.toString(), item.assignments]),
      );

      const enrichedSubjects = subjects.map((item) => ({
        ...item,
        assignmentCount: countMap.get(item._id.toString()) || 0,
      }));

      const [totalAssignments, activeSubjects] = await Promise.all([
        ClassSubject.countDocuments({
          school: req.user.school,
          status: "active",
        }),
        Subject.countDocuments({
          school: req.user.school,
          status: "active",
        }),
      ]);

      res.render("admin/subjects/index", {
        title: "Subjects — Eduvera",
        user: req.user,
        school: req.school,
        subjects: enrichedSubjects,
        totalAssignments,
        activeSubjects,
        created: req.query.created === "1",
        updated: req.query.updated === "1",
        deleted: req.query.deleted === "1",
      });
    } catch (error) {
      console.error("SUBJECT LIST ERROR:", error);
      res.status(500).send("Unable to load subjects.");
    }
  },
);

/* =========================================================
   NEW SUBJECT
========================================================= */

router.get(
  "/subjects/new",
  protect,
  requireRole("school_admin"),
  loadSchool,
  (req, res) => {
    res.render("admin/subjects/new", {
      title: "Add Subject — Eduvera",
      user: req.user,
      school: req.school,
      formData: { category: "core", status: "active" },
      error: null,
    });
  },
);

router.post(
  "/subjects",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const name = String(req.body.name || "").trim();
      const code = normalizeCode(req.body.code);
      const shortName = String(req.body.shortName || "").trim();
      const description = String(req.body.description || "").trim();
      const category = req.body.category || "core";
      const status = req.body.status || "active";

      if (!name || !code) {
        return res.status(400).render("admin/subjects/new", {
          title: "Add Subject — Eduvera",
          user: req.user,
          school: req.school,
          formData: req.body,
          error: "Subject name and subject code are required.",
        });
      }

      const existing = await Subject.findOne({
        school: req.user.school,
        code,
      });

      if (existing) {
        return res.status(409).render("admin/subjects/new", {
          title: "Add Subject — Eduvera",
          user: req.user,
          school: req.school,
          formData: req.body,
          error: "A subject with this code already exists in your school.",
        });
      }

      const subject = await Subject.create({
        school: req.user.school,
        name,
        code,
        shortName,
        description,
        category,
        status,
      });

      return res.redirect(`/admin/subjects/${subject._id}`);
    } catch (error) {
      console.error("CREATE SUBJECT ERROR:", error);

      return res.status(500).render("admin/subjects/new", {
        title: "Add Subject — Eduvera",
        user: req.user,
        school: req.school,
        formData: req.body,
        error:
          error.code === 11000
            ? "A subject with this code already exists in your school."
            : error.message,
      });
    }
  },
);

/* =========================================================
   SUBJECT DETAILS + CLASS ASSIGNMENTS
========================================================= */

router.get(
  "/subjects/:id",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const [subject, assignments, classes, teachers] = await Promise.all([
        Subject.findOne({
          _id: req.params.id,
          school: req.user.school,
        }).lean(),

        ClassSubject.find({
          school: req.user.school,
          subject: req.params.id,
        })
          .populate("class", "name section code academicSession status")
          .populate("teacher", "firstName lastName email")
          .sort({ academicSession: -1, createdAt: -1 })
          .lean(),

        getActiveClasses(req.user.school),
        getTeachers(req.user.school),
      ]);

      if (!subject) {
        return res.status(404).send("Subject not found.");
      }

      const allocatedClassSessions = new Set(
        assignments
          .filter((item) => item.class)
          .map(
            (item) =>
              `${item.class._id.toString()}:${item.academicSession}`,
          ),
      );

      const availableClasses = classes.filter(
        (classItem) =>
          !allocatedClassSessions.has(
            `${classItem._id.toString()}:${classItem.academicSession}`,
          ),
      );

      return res.render(
        "admin/subjects/view",
        subjectPageData(req, subject, {
          title: `${subject.name} — Eduvera`,
          assignments,
          classes: availableClasses,
          hasActiveClasses: classes.length > 0,
          teachers,
          assigned: req.query.assigned === "1",
          assignmentUpdated: req.query.assignmentUpdated === "1",
          assignmentDeleted: req.query.assignmentDeleted === "1",
          assignmentError: req.query.assignmentError || "",
          updated: req.query.updated === "1",
        }),
      );
    } catch (error) {
      console.error("SUBJECT DETAILS ERROR:", error);
      return res.status(500).send("Unable to load subject details.");
    }
  },
);

/* =========================================================
   EDIT SUBJECT
========================================================= */

router.get(
  "/subjects/:id/edit",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const subject = await Subject.findOne({
        _id: req.params.id,
        school: req.user.school,
      }).lean();

      if (!subject) {
        return res.status(404).send("Subject not found.");
      }

      return res.render("admin/subjects/edit", {
        title: "Edit Subject — Eduvera",
        user: req.user,
        school: req.school,
        subject,
        error: null,
      });
    } catch (error) {
      console.error("EDIT SUBJECT PAGE ERROR:", error);
      return res.status(500).send("Unable to load subject editor.");
    }
  },
);

router.post(
  "/subjects/:id",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const name = String(req.body.name || "").trim();
      const code = normalizeCode(req.body.code);

      if (!name || !code) {
        const subject = await Subject.findOne({
          _id: req.params.id,
          school: req.user.school,
        }).lean();

        if (!subject) return res.status(404).send("Subject not found.");

        return res.status(400).render("admin/subjects/edit", {
          title: "Edit Subject — Eduvera",
          user: req.user,
          school: req.school,
          subject: { ...subject, ...req.body },
          error: "Subject name and code are required.",
        });
      }

      const duplicate = await Subject.findOne({
        school: req.user.school,
        code,
        _id: { $ne: req.params.id },
      });

      if (duplicate) {
        const subject = await Subject.findOne({
          _id: req.params.id,
          school: req.user.school,
        }).lean();

        if (!subject) return res.status(404).send("Subject not found.");

        return res.status(409).render("admin/subjects/edit", {
          title: "Edit Subject — Eduvera",
          user: req.user,
          school: req.school,
          subject: { ...subject, ...req.body },
          error: "Another subject already uses this code.",
        });
      }

      const nextStatus = req.body.status || "active";
      if (nextStatus === "inactive") {
        const currentSession = req.school.academicSession?.name || "2026/2027";
        const scheduled = await TimetableEntry.exists({
          school: req.user.school,
          subject: req.params.id,
          academicSession: currentSession,
        });
        if (scheduled) {
          const currentSubject = await Subject.findOne({
            _id: req.params.id,
            school: req.user.school,
          }).lean();
          if (!currentSubject) return res.status(404).send("Subject not found.");
          return res.status(409).render("admin/subjects/edit", {
            title: "Edit Subject — Eduvera",
            user: req.user,
            school: req.school,
            subject: { ...currentSubject, ...req.body },
            error: "This subject has lessons in the current timetable. Remove or reschedule those lessons before making the subject inactive.",
          });
        }
      }

      const subject = await Subject.findOneAndUpdate(
        {
          _id: req.params.id,
          school: req.user.school,
        },
        {
          name,
          code,
          shortName: String(req.body.shortName || "").trim(),
          description: String(req.body.description || "").trim(),
          category: req.body.category || "core",
          status: nextStatus,
        },
        {
          new: true,
          runValidators: true,
        },
      );

      if (!subject) {
        return res.status(404).send("Subject not found.");
      }

      return res.redirect(`/admin/subjects/${subject._id}?updated=1`);
    } catch (error) {
      console.error("UPDATE SUBJECT ERROR:", error);
      return res.status(500).send("Unable to update subject.");
    }
  },
);

/* =========================================================
   DELETE SUBJECT
========================================================= */

router.post(
  "/subjects/:id/delete",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const subject = await Subject.findOne({
        _id: req.params.id,
        school: req.user.school,
      });

      if (!subject) {
        return res.status(404).send("Subject not found.");
      }

      const assignmentCount = await ClassSubject.countDocuments({
        school: req.user.school,
        subject: subject._id,
      });

      if (assignmentCount > 0) {
        return res.redirect(
          `/admin/subjects/${subject._id}?assignmentError=in_use`,
        );
      }

      await subject.deleteOne();

      return res.redirect("/admin/subjects?deleted=1");
    } catch (error) {
      console.error("DELETE SUBJECT ERROR:", error);
      return res.status(500).send("Unable to delete subject.");
    }
  },
);

/* =========================================================
   ASSIGN SUBJECT TO A CLASS
========================================================= */

router.post(
  "/subjects/:id/assignments",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const [subject, classDoc] = await Promise.all([
        Subject.findOne({
          _id: req.params.id,
          school: req.user.school,
        }),

        ClassModel.findOne({
          _id: req.body.classId,
          school: req.user.school,
          status: "active",
        }),
      ]);

      if (!subject) return res.status(404).send("Subject not found.");

      if (subject.status !== "active") {
        return res.redirect(
          `/admin/subjects/${subject._id}?assignmentError=inactive_subject`,
        );
      }

      if (!classDoc) {
        return res.redirect(
          `/admin/subjects/${subject._id}?assignmentError=invalid_class`,
        );
      }

      let teacherId = null;

      if (req.body.teacherId) {
        const teacher = await User.findOne({
          _id: req.body.teacherId,
          school: req.user.school,
          role: { $in: ["teacher", "sub_teacher"] },
          isActive: true,
        });

        if (!teacher) {
          return res.redirect(
            `/admin/subjects/${subject._id}?assignmentError=invalid_teacher`,
          );
        }

        teacherId = teacher._id;
      }

      await ClassSubject.create({
        school: req.user.school,
        class: classDoc._id,
        subject: subject._id,
        teacher: teacherId,
        academicSession: classDoc.academicSession,
        status: "active",
      });

      return res.redirect(
        `/admin/subjects/${subject._id}?assigned=1`,
      );
    } catch (error) {
      if (error.code === 11000) {
        return res.redirect(
          `/admin/subjects/${req.params.id}?assignmentError=duplicate`,
        );
      }

      console.error("ASSIGN SUBJECT ERROR:", error);
      return res.status(500).send("Unable to assign subject to class.");
    }
  },
);

/* =========================================================
   UPDATE SUBJECT TEACHER
========================================================= */

router.post(
  "/subjects/:id/assignments/:assignmentId",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const assignment = await ClassSubject.findOne({
        _id: req.params.assignmentId,
        subject: req.params.id,
        school: req.user.school,
      });

      if (!assignment) {
        return res.status(404).send("Subject assignment not found.");
      }

      let teacherId = null;

      if (req.body.teacherId) {
        const teacher = await User.findOne({
          _id: req.body.teacherId,
          school: req.user.school,
          role: { $in: ["teacher", "sub_teacher"] },
          isActive: true,
        });

        if (!teacher) {
          return res.redirect(
            `/admin/subjects/${req.params.id}?assignmentError=invalid_teacher`,
          );
        }

        teacherId = teacher._id;
      }

      const scheduleExists = await TimetableEntry.exists({
        school: req.user.school,
        classSubject: assignment._id,
      });

      if (
        scheduleExists &&
        String(assignment.teacher || "") !== String(teacherId || "")
      ) {
        return res.redirect(
          `/admin/subjects/${req.params.id}?assignmentError=timetable_in_use`,
        );
      }

      const examAllocations = await ExaminationSubject.find({
        school: req.user.school,
        classSubject: assignment._id,
      }).populate("examination", "status");
      const hasUnpublishedAssessment = examAllocations.some(
        (item) => item.examination && item.examination.status !== "published",
      );

      if (
        hasUnpublishedAssessment &&
        String(assignment.teacher || "") !== String(teacherId || "")
      ) {
        return res.redirect(
          `/admin/subjects/${req.params.id}?assignmentError=assessment_in_use`,
        );
      }

      assignment.teacher = teacherId;
      await assignment.save();

      return res.redirect(
        `/admin/subjects/${req.params.id}?assignmentUpdated=1`,
      );
    } catch (error) {
      console.error("UPDATE SUBJECT TEACHER ERROR:", error);
      return res.status(500).send("Unable to update subject teacher.");
    }
  },
);

/* =========================================================
   REMOVE SUBJECT FROM CLASS
========================================================= */

router.post(
  "/subjects/:id/assignments/:assignmentId/delete",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const existingAssignment = await ClassSubject.findOne({
        _id: req.params.assignmentId,
        subject: req.params.id,
        school: req.user.school,
      });

      if (!existingAssignment) {
        return res.status(404).send("Subject assignment not found.");
      }

      const scheduleExists = await TimetableEntry.exists({
        school: req.user.school,
        classSubject: existingAssignment._id,
      });

      if (scheduleExists) {
        return res.redirect(
          `/admin/subjects/${req.params.id}?assignmentError=timetable_in_use`,
        );
      }

      const examAllocations = await ExaminationSubject.find({
        school: req.user.school,
        classSubject: existingAssignment._id,
      }).populate("examination", "status");
      const hasUnpublishedAssessment = examAllocations.some(
        (item) => item.examination && item.examination.status !== "published",
      );

      if (hasUnpublishedAssessment) {
        return res.redirect(
          `/admin/subjects/${req.params.id}?assignmentError=assessment_in_use`,
        );
      }

      const removed = await ClassSubject.findOneAndDelete({
        _id: existingAssignment._id,
        subject: req.params.id,
        school: req.user.school,
      });

      if (!removed) {
        return res.status(404).send("Subject assignment not found.");
      }

      return res.redirect(
        `/admin/subjects/${req.params.id}?assignmentDeleted=1`,
      );
    } catch (error) {
      console.error("REMOVE SUBJECT ASSIGNMENT ERROR:", error);
      return res.status(500).send("Unable to remove subject assignment.");
    }
  },
);

module.exports = router;
