const express = require("express");

const User = require("../models/User");
const School = require("../models/School");
const ClassModel = require("../models/Class");
const ClassSubject = require("../models/ClassSubject");
const TeacherProfile = require("../models/TeacherProfile");
const ExaminationSubject = require("../models/ExaminationSubject");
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
    console.error("TEACHER LOAD SCHOOL ERROR:", error);
    return res.status(500).send("Unable to load school information.");
  }
};

const clean = (value) => String(value || "").trim();

const normalizeEmail = (value) => clean(value).toLowerCase();

const normalizeEmployeeId = (value) => clean(value).toUpperCase();

const employmentTypes = ["full_time", "part_time", "contract"];

const readProfileFields = (body) => ({
  employeeId: normalizeEmployeeId(body.employeeId),
  department: clean(body.department),
  designation: clean(body.designation) || "Teacher",
  qualification: clean(body.qualification),
  specialization: clean(body.specialization),
  employmentType: employmentTypes.includes(body.employmentType)
    ? body.employmentType
    : "full_time",
  hireDate: body.hireDate || null,
  address: clean(body.address),
  notes: clean(body.notes),
});

const renderTeacherForm = (res, status, data) =>
  res.status(status).render("admin/teachers/new", {
    title: "Add Teacher — Eduvera",
    ...data,
  });

/* =========================================================
   TEACHER DIRECTORY
========================================================= */

router.get(
  "/teachers",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const teachers = await User.find({
        school: req.user.school,
        role: "teacher",
      })
        .select("firstName lastName email phone isActive lastLogin createdAt")
        .sort({ firstName: 1, lastName: 1 })
        .lean();

      const teacherIds = teachers.map((teacher) => teacher._id);

      const [profiles, classCounts, subjectCounts] = await Promise.all([
        TeacherProfile.find({
          school: req.user.school,
          user: { $in: teacherIds },
        }).lean(),

        teacherIds.length
          ? ClassModel.aggregate([
              {
                $match: {
                  school: req.user.school,
                  classTeacher: { $in: teacherIds },
                },
              },
              {
                $group: {
                  _id: "$classTeacher",
                  count: { $sum: 1 },
                },
              },
            ])
          : [],

        teacherIds.length
          ? ClassSubject.aggregate([
              {
                $match: {
                  school: req.user.school,
                  teacher: { $in: teacherIds },
                  status: "active",
                },
              },
              {
                $group: {
                  _id: "$teacher",
                  count: { $sum: 1 },
                },
              },
            ])
          : [],
      ]);

      const profileMap = new Map(
        profiles.map((profile) => [profile.user.toString(), profile]),
      );
      const classCountMap = new Map(
        classCounts.map((item) => [item._id.toString(), item.count]),
      );
      const subjectCountMap = new Map(
        subjectCounts.map((item) => [item._id.toString(), item.count]),
      );

      const directory = teachers.map((teacher) => ({
        ...teacher,
        profile: profileMap.get(teacher._id.toString()) || null,
        classCount: classCountMap.get(teacher._id.toString()) || 0,
        subjectCount: subjectCountMap.get(teacher._id.toString()) || 0,
      }));

      res.render("admin/teachers/index", {
        title: "Teachers — Eduvera",
        user: req.user,
        school: req.school,
        teachers: directory,
        totalTeachers: teachers.length,
        activeTeachers: teachers.filter((teacher) => teacher.isActive).length,
        inactiveTeachers: teachers.filter((teacher) => !teacher.isActive).length,
        created: req.query.created === "1",
        updated: req.query.updated === "1",
        statusChanged: req.query.statusChanged === "1",
      });
    } catch (error) {
      console.error("TEACHER DIRECTORY ERROR:", error);
      res.status(500).send("Unable to load the teacher directory.");
    }
  },
);

/* =========================================================
   NEW TEACHER
========================================================= */

router.get(
  "/teachers/new",
  protect,
  requireRole("school_admin"),
  loadSchool,
  (req, res) => {
    res.render("admin/teachers/new", {
      title: "Add Teacher — Eduvera",
      user: req.user,
      school: req.school,
      formData: {
        designation: "Teacher",
        employmentType: "full_time",
      },
      error: null,
    });
  },
);

/* =========================================================
   CREATE TEACHER ACCOUNT + STAFF PROFILE
========================================================= */

router.post(
  "/teachers",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    let createdUser = null;

    try {
      const firstName = clean(req.body.firstName);
      const lastName = clean(req.body.lastName);
      const email = normalizeEmail(req.body.email);
      const phone = clean(req.body.phone);
      const password = String(req.body.password || "");
      const confirmPassword = String(req.body.confirmPassword || "");
      const profileFields = readProfileFields(req.body);
      const formData = {
        ...req.body,
        ...profileFields,
        firstName,
        lastName,
        email,
        phone,
      };

      if (!firstName || !lastName || !email || !password) {
        return renderTeacherForm(res, 400, {
          user: req.user,
          school: req.school,
          formData,
          error: "First name, last name, email and initial password are required.",
        });
      }

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return renderTeacherForm(res, 400, {
          user: req.user,
          school: req.school,
          formData,
          error: "Enter a valid email address.",
        });
      }

      if (password.length < 8) {
        return renderTeacherForm(res, 400, {
          user: req.user,
          school: req.school,
          formData,
          error: "The initial password must be at least 8 characters.",
        });
      }

      if (confirmPassword && password !== confirmPassword) {
        return renderTeacherForm(res, 400, {
          user: req.user,
          school: req.school,
          formData,
          error: "The password confirmation does not match.",
        });
      }

      // Login currently looks users up by email, so prevent cross-school
      // email collisions as well as duplicates within this school.
      const existingAccount = await User.findOne({ email }).select("_id school");

      if (existingAccount) {
        return renderTeacherForm(res, 409, {
          user: req.user,
          school: req.school,
          formData,
          error: "This email already belongs to an Eduvera account. Use a different email address.",
        });
      }

      if (profileFields.employeeId) {
        const existingEmployeeId = await TeacherProfile.findOne({
          school: req.user.school,
          employeeId: profileFields.employeeId,
        }).select("_id");

        if (existingEmployeeId) {
          return renderTeacherForm(res, 409, {
            user: req.user,
            school: req.school,
            formData,
            error: "This staff ID is already in use by another teacher in your school.",
          });
        }
      }

      createdUser = await User.create({
        school: req.user.school,
        firstName,
        lastName,
        email,
        password,
        phone,
        role: "teacher",
        isActive: true,
      });

      await TeacherProfile.create({
        school: req.user.school,
        user: createdUser._id,
        ...profileFields,
      });

      return res.redirect("/admin/teachers?created=1");
    } catch (error) {
      if (createdUser) {
        await User.findOneAndDelete({
          _id: createdUser._id,
          school: req.user.school,
          role: "teacher",
        }).catch((rollbackError) => {
          console.error("TEACHER CREATE ROLLBACK ERROR:", rollbackError);
        });
      }

      console.error("CREATE TEACHER ERROR:", error);

      return renderTeacherForm(res, error.code === 11000 ? 409 : 500, {
        user: req.user,
        school: req.school,
        formData: req.body,
        error:
          error.code === 11000
            ? "A teacher account or staff ID with these details already exists."
            : "Unable to create the teacher account. Check the details and try again.",
      });
    }
  },
);

/* =========================================================
   TEACHER PROFILE
========================================================= */

router.get(
  "/teachers/:id",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const teacher = await User.findOne({
        _id: req.params.id,
        school: req.user.school,
        role: "teacher",
      })
        .select("firstName lastName email phone isActive lastLogin createdAt")
        .lean();

      if (!teacher) {
        return res.status(404).send("Teacher not found.");
      }

      const [profile, classes, subjectAssignments] = await Promise.all([
        TeacherProfile.findOne({
          school: req.user.school,
          user: teacher._id,
        }).lean(),

        ClassModel.find({
          school: req.user.school,
          classTeacher: teacher._id,
        })
          .select("name section code academicSession status")
          .sort({ academicSession: -1, name: 1 })
          .lean(),

        ClassSubject.find({
          school: req.user.school,
          teacher: teacher._id,
        })
          .populate("class", "name section code academicSession")
          .populate("subject", "name code")
          .sort({ academicSession: -1 })
          .lean(),
      ]);

      res.render("admin/teachers/view", {
        title: `${teacher.firstName} ${teacher.lastName} — Eduvera`,
        user: req.user,
        school: req.school,
        teacher,
        profile,
        classes,
        subjectAssignments,
        updated: req.query.updated === "1",
        statusChanged: req.query.statusChanged === "1",
      });
    } catch (error) {
      console.error("TEACHER PROFILE ERROR:", error);
      res.status(500).send("Unable to load the teacher profile.");
    }
  },
);

/* =========================================================
   EDIT TEACHER
========================================================= */

router.get(
  "/teachers/:id/edit",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const [teacher, profile] = await Promise.all([
        User.findOne({
          _id: req.params.id,
          school: req.user.school,
          role: "teacher",
        })
          .select("firstName lastName email phone isActive")
          .lean(),

        TeacherProfile.findOne({
          school: req.user.school,
          user: req.params.id,
        }).lean(),
      ]);

      if (!teacher) {
        return res.status(404).send("Teacher not found.");
      }

      res.render("admin/teachers/edit", {
        title: "Edit Teacher — Eduvera",
        user: req.user,
        school: req.school,
        teacher,
        profile: profile || {},
        error: null,
      });
    } catch (error) {
      console.error("EDIT TEACHER PAGE ERROR:", error);
      res.status(500).send("Unable to load the teacher editor.");
    }
  },
);

/* =========================================================
   UPDATE TEACHER + PROFILE
========================================================= */

router.post(
  "/teachers/:id",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const teacher = await User.findOne({
        _id: req.params.id,
        school: req.user.school,
        role: "teacher",
      });

      if (!teacher) {
        return res.status(404).send("Teacher not found.");
      }

      const firstName = clean(req.body.firstName);
      const lastName = clean(req.body.lastName);
      const email = normalizeEmail(req.body.email);
      const phone = clean(req.body.phone);
      const newPassword = String(req.body.password || "");
      const profileFields = readProfileFields(req.body);

      if (!firstName || !lastName || !email) {
        const profile = await TeacherProfile.findOne({
          school: req.user.school,
          user: teacher._id,
        }).lean();

        return res.status(400).render("admin/teachers/edit", {
          title: "Edit Teacher — Eduvera",
          user: req.user,
          school: req.school,
          teacher: { ...teacher.toObject(), ...req.body },
          profile: { ...(profile || {}), ...profileFields },
          error: "First name, last name and email are required.",
        });
      }

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        const profile = await TeacherProfile.findOne({
          school: req.user.school,
          user: teacher._id,
        }).lean();

        return res.status(400).render("admin/teachers/edit", {
          title: "Edit Teacher — Eduvera",
          user: req.user,
          school: req.school,
          teacher: { ...teacher.toObject(), ...req.body },
          profile: { ...(profile || {}), ...profileFields },
          error: "Enter a valid email address.",
        });
      }

      if (newPassword && newPassword.length < 8) {
        const profile = await TeacherProfile.findOne({
          school: req.user.school,
          user: teacher._id,
        }).lean();

        return res.status(400).render("admin/teachers/edit", {
          title: "Edit Teacher — Eduvera",
          user: req.user,
          school: req.school,
          teacher: { ...teacher.toObject(), ...req.body },
          profile: { ...(profile || {}), ...profileFields },
          error: "A new password must be at least 8 characters.",
        });
      }

      const duplicateAccount = await User.findOne({
        email,
        _id: { $ne: teacher._id },
      }).select("_id");

      if (duplicateAccount) {
        const profile = await TeacherProfile.findOne({
          school: req.user.school,
          user: teacher._id,
        }).lean();

        return res.status(409).render("admin/teachers/edit", {
          title: "Edit Teacher — Eduvera",
          user: req.user,
          school: req.school,
          teacher: { ...teacher.toObject(), ...req.body },
          profile: { ...(profile || {}), ...profileFields },
          error: "This email already belongs to another Eduvera account.",
        });
      }

      if (profileFields.employeeId) {
        const duplicateEmployeeId = await TeacherProfile.findOne({
          school: req.user.school,
          employeeId: profileFields.employeeId,
          user: { $ne: teacher._id },
        }).select("_id");

        if (duplicateEmployeeId) {
          const profile = await TeacherProfile.findOne({
            school: req.user.school,
            user: teacher._id,
          }).lean();

          return res.status(409).render("admin/teachers/edit", {
            title: "Edit Teacher — Eduvera",
            user: req.user,
            school: req.school,
            teacher: { ...teacher.toObject(), ...req.body },
            profile: { ...(profile || {}), ...profileFields },
            error: "This staff ID is already in use by another teacher in your school.",
          });
        }
      }

      teacher.firstName = firstName;
      teacher.lastName = lastName;
      teacher.email = email;
      teacher.phone = phone;

      if (newPassword) {
        teacher.password = newPassword;
      }

      await teacher.save();

      await TeacherProfile.findOneAndUpdate(
        {
          school: req.user.school,
          user: teacher._id,
        },
        {
          $set: profileFields,
          $setOnInsert: {
            school: req.user.school,
            user: teacher._id,
          },
        },
        {
          upsert: true,
          new: true,
          runValidators: true,
          setDefaultsOnInsert: true,
        },
      );

      return res.redirect(`/admin/teachers/${teacher._id}?updated=1`);
    } catch (error) {
      console.error("UPDATE TEACHER ERROR:", error);

      return res.status(500).send(
        error.code === 11000
          ? "This email or staff ID is already in use."
          : "Unable to update the teacher profile.",
      );
    }
  },
);

/* =========================================================
   ACTIVATE / DEACTIVATE (SOFT STATUS CHANGE)
========================================================= */

router.post(
  "/teachers/:id/status",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const teacher = await User.findOne({
        _id: req.params.id,
        school: req.user.school,
        role: "teacher",
      });

      if (!teacher) {
        return res.status(404).send("Teacher not found.");
      }

      const action = req.body.action;

      if (!["activate", "deactivate"].includes(action)) {
        return res.status(400).send("Invalid teacher status action.");
      }

      if (action === "deactivate") {
        const currentSession = req.school.academicSession?.name || "2026/2027";
        const scheduled = await TimetableEntry.exists({
          school: req.user.school,
          teacher: teacher._id,
          academicSession: currentSession,
        });
        if (scheduled) {
          return res.status(409).send(
            "This teacher has timetable lessons in the current academic session. Remove or reassign those lessons before deactivating the account.",
          );
        }

        const examAllocations = await ExaminationSubject.find({
          school: req.user.school,
          teacher: teacher._id,
        }).populate("examination", "status");

        const hasUnpublishedAssessment = examAllocations.some(
          (item) => item.examination && item.examination.status !== "published",
        );

        if (hasUnpublishedAssessment) {
          return res.status(409).send(
            "This teacher is assigned to an examination that has not been published yet. Publish or reassign those assessments before deactivating the account.",
          );
        }
      }

      teacher.isActive = action === "activate";
      await teacher.save();

      return res.redirect(
        `/admin/teachers/${teacher._id}?statusChanged=1`,
      );
    } catch (error) {
      console.error("CHANGE TEACHER STATUS ERROR:", error);
      return res.status(500).send("Unable to change teacher status.");
    }
  },
);

module.exports = router;
