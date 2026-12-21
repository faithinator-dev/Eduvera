const express = require("express");
const mongoose = require("mongoose");

const School = require("../models/School");
const Student = require("../models/Student");
const ClassModel = require("../models/Class");
const ClassSubject = require("../models/ClassSubject");
const AttendanceRecord = require("../models/AttendanceRecord");

const { protect, requireRole } = require("../middleware/auth");

const router = express.Router();

const STATUSES = ["present", "absent", "late", "excused"];

const clean = (value) => String(value || "").trim();

const todayKey = () => new Date().toISOString().slice(0, 10);

const isDateKey = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return false;
  const parsed = new Date(String(value) + "T00:00:00.000Z");
  return !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === String(value);
};

const toUtcDate = (value) => new Date(value + "T00:00:00.000Z");

const formatDateKey = (date) => new Date(date).toISOString().slice(0, 10);

const dayAfter = (dateKey) => {
  const date = toUtcDate(dateKey);
  date.setUTCDate(date.getUTCDate() + 1);
  return date;
};

const classLabel = (item) =>
  item ? item.name + (item.section ? " " + item.section : "") : "Class unavailable";

const loadSchool = async (req, res, next) => {
  try {
    if (!req.user || !req.user.school) {
      return res.status(401).send("Your school information is missing.");
    }

    const school = await School.findById(req.user.school);

    if (!school) {
      return res.status(404).send("School not found.");
    }

    req.school = school;
    return next();
  } catch (error) {
    console.error("ATTENDANCE LOAD SCHOOL ERROR:", error);
    return res.status(500).send("Unable to load your school information.");
  }
};

const getTeacherClassIds = async (schoolId, teacherId) => {
  const subjectClassIds = await ClassSubject.distinct("class", {
    school: schoolId,
    teacher: teacherId,
    status: "active",
  });

  const classes = await ClassModel.find({
    school: schoolId,
    status: "active",
    $or: [
      { classTeacher: teacherId },
      { _id: { $in: subjectClassIds } },
    ],
  })
    .select("_id")
    .lean();

  return classes.map((item) => item._id);
};

const getAccessibleClass = async (req, classId) => {
  if (!mongoose.isValidObjectId(classId)) return null;

  const classDoc = await ClassModel.findOne({
    _id: classId,
    school: req.user.school,
    status: "active",
  });

  if (!classDoc) return null;

  if (req.user.role === "school_admin" || req.user.role === "school_super_admin") return classDoc;

  if (req.user.role !== "teacher") return null;

  const isClassTeacher =
    classDoc.classTeacher &&
    classDoc.classTeacher.toString() === req.user._id.toString();

  if (isClassTeacher) return classDoc;

  const subjectAssignment = await ClassSubject.exists({
    school: req.user.school,
    class: classDoc._id,
    teacher: req.user._id,
    status: "active",
  });

  return subjectAssignment ? classDoc : null;
};

const getRegisterData = async (req, classDoc, dateKey) => {
  const date = toUtcDate(dateKey);

  const [students, records] = await Promise.all([
    Student.find({
      school: req.user.school,
      class: classDoc._id,
      status: "active",
    })
      .select("firstName middleName lastName admissionNumber")
      .sort({ firstName: 1, lastName: 1 })
      .lean(),

    AttendanceRecord.find({
      school: req.user.school,
      class: classDoc._id,
      date,
    })
      .populate("markedBy", "firstName lastName")
      .populate("updatedBy", "firstName lastName")
      .lean(),
  ]);

  const recordMap = Object.fromEntries(
    records.map((record) => [record.student.toString(), record]),
  );

  const statusCounts = {
    present: 0,
    absent: 0,
    late: 0,
    excused: 0,
    unmarked: 0,
  };

  students.forEach((student) => {
    const record = recordMap[student._id.toString()];
    if (record) statusCounts[record.status] += 1;
    else statusCounts.unmarked += 1;
  });

  return { students, records, recordMap, statusCounts };
};

const renderRegister = async (req, res, classDoc, dateKey, isAdmin, extra = {}) => {
  const data = await getRegisterData(req, classDoc, dateKey);
  const view = isAdmin
    ? "admin/attendance/register"
    : "teacher/attendance/register";

  return res.render(view, {
    title: "Attendance Register — Eduvera",
    user: req.user,
    school: req.school,
    classDoc,
    dateKey,
    ...data,
    ...extra,
  });
};

const saveRegister = async (req, res, classDoc, isAdmin) => {
  const dateKey = clean(req.body.date);
  if (!isDateKey(dateKey)) {
    return res.status(400).send("Choose a valid attendance date.");
  }

  const students = await Student.find({
    school: req.user.school,
    class: classDoc._id,
    status: "active",
  })
    .select("_id firstName lastName")
    .lean();

  if (!students.length) {
    return res.status(400).send("There are no active students in this class.");
  }

  const submitted = req.body.attendance;
  if (!submitted || typeof submitted !== "object" || Array.isArray(submitted)) {
    return res.status(400).send("No attendance statuses were submitted.");
  }

  const studentIds = new Set(students.map((student) => student._id.toString()));
  const normalized = [];

  for (const student of students) {
    const id = student._id.toString();
    const nextStatus = clean(submitted[id]);

    if (!studentIds.has(id) || !STATUSES.includes(nextStatus)) {
      return res.status(400).send(
        "Select a valid attendance status for every active student before saving.",
      );
    }

    normalized.push({ student, nextStatus });
  }

  const date = toUtcDate(dateKey);
  const existingRecords = await AttendanceRecord.find({
    school: req.user.school,
    class: classDoc._id,
    date,
    student: { $in: students.map((student) => student._id) },
  });

  const existingMap = new Map(
    existingRecords.map((record) => [record.student.toString(), record]),
  );

  const changedExisting = normalized.filter(({ student, nextStatus }) => {
    const existing = existingMap.get(student._id.toString());
    return existing && existing.status !== nextStatus;
  });

  const correctionReason = clean(req.body.correctionReason).slice(0, 500);

  if (changedExisting.length && !correctionReason) {
    return res.status(400).send(
      "A correction reason is required because this register contains previously saved statuses that you are changing. Go back, add the reason, and submit again.",
    );
  }

  for (const item of normalized) {
    const id = item.student._id.toString();
    const existing = existingMap.get(id);

    if (existing && existing.status === item.nextStatus) continue;

    if (existing) {
      const previousStatus = existing.status;
      existing.status = item.nextStatus;
      existing.updatedBy = req.user._id;
      existing.history.push({
        previousStatus,
        newStatus: item.nextStatus,
        reason: correctionReason,
        changedBy: req.user._id,
        changedAt: new Date(),
      });
      await existing.save();
    } else {
      await AttendanceRecord.create({
        school: req.user.school,
        class: classDoc._id,
        student: item.student._id,
        date,
        academicSession: classDoc.academicSession,
        status: item.nextStatus,
        markedBy: req.user._id,
        updatedBy: req.user._id,
        history: [
          {
            previousStatus: null,
            newStatus: item.nextStatus,
            reason: "Initial attendance entry",
            changedBy: req.user._id,
          },
        ],
      });
    }
  }

  const redirectBase = isAdmin
    ? "/admin/attendance/class/"
    : "/teacher/attendance/class/";

  return res.redirect(
    redirectBase + classDoc._id + "?date=" + dateKey + "&saved=1",
  );
};

/* =========================================================
   ADMIN: DAILY ATTENDANCE OVERVIEW
========================================================= */

router.get(
  "/admin/attendance",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const dateKey = isDateKey(req.query.date) ? req.query.date : todayKey();
      const date = toUtcDate(dateKey);

      const [classes, records] = await Promise.all([
        ClassModel.find({
          school: req.user.school,
          status: "active",
        })
          .populate("classTeacher", "firstName lastName")
          .sort({ name: 1, section: 1 })
          .lean(),

        AttendanceRecord.find({
          school: req.user.school,
          date,
        })
          .select("class status")
          .lean(),
      ]);

      const summaryMap = new Map();
      records.forEach((record) => {
        const id = record.class.toString();
        if (!summaryMap.has(id)) {
          summaryMap.set(id, {
            present: 0,
            absent: 0,
            late: 0,
            excused: 0,
            total: 0,
          });
        }
        const summary = summaryMap.get(id);
        summary[record.status] += 1;
        summary.total += 1;
      });

      const classRows = classes.map((classDoc) => ({
        ...classDoc,
        summary: summaryMap.get(classDoc._id.toString()) || {
          present: 0,
          absent: 0,
          late: 0,
          excused: 0,
          total: 0,
        },
      }));

      return res.render("admin/attendance/index", {
        title: "Attendance — Eduvera",
        user: req.user,
        school: req.school,
        dateKey,
        classes: classRows,
        totalRecords: records.length,
        saved: req.query.saved === "1",
      });
    } catch (error) {
      console.error("ATTENDANCE OVERVIEW ERROR:", error);
      return res.status(500).send("Unable to load the attendance overview.");
    }
  },
);

/* =========================================================
   ADMIN: REPORTS AND CLASS COMPARISON
========================================================= */

router.get(
  "/admin/attendance/reports",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const nowKey = todayKey();
      const defaultFrom = nowKey.slice(0, 8) + "01";
      const fromKey = isDateKey(req.query.from) ? req.query.from : defaultFrom;
      const toKey = isDateKey(req.query.to) ? req.query.to : nowKey;

      if (fromKey > toKey) {
        return res.status(400).send("The report start date must be before its end date.");
      }

      let selectedClass = null;
      const filter = {
        school: req.user.school,
        date: {
          $gte: toUtcDate(fromKey),
          $lt: dayAfter(toKey),
        },
      };

      if (req.query.classId) {
        if (!mongoose.isValidObjectId(req.query.classId)) {
          return res.status(400).send("Invalid class filter.");
        }

        selectedClass = await ClassModel.findOne({
          _id: req.query.classId,
          school: req.user.school,
        }).lean();

        if (!selectedClass) {
          return res.status(404).send("Class not found.");
        }

        filter.class = selectedClass._id;
      }

      const [records, allClasses] = await Promise.all([
        AttendanceRecord.find(filter)
          .populate("class", "name section code")
          .select("class date status")
          .sort({ date: 1 })
          .lean(),

        ClassModel.find({
          school: req.user.school,
          status: "active",
        })
          .select("name section code")
          .sort({ name: 1, section: 1 })
          .lean(),
      ]);

      const total = {
        present: 0,
        absent: 0,
        late: 0,
        excused: 0,
      };
      const classMap = new Map();
      const dayMap = new Map();

      records.forEach((record) => {
        total[record.status] += 1;
        const classId = record.class?._id?.toString() || "unknown";
        const label = classLabel(record.class);

        if (!classMap.has(classId)) {
          classMap.set(classId, {
            id: classId,
            label,
            present: 0,
            absent: 0,
            late: 0,
            excused: 0,
            total: 0,
          });
        }

        const classRow = classMap.get(classId);
        classRow[record.status] += 1;
        classRow.total += 1;

        const dayKey = formatDateKey(record.date);
        if (!dayMap.has(dayKey)) {
          dayMap.set(dayKey, {
            date: dayKey,
            present: 0,
            absent: 0,
            late: 0,
            excused: 0,
            total: 0,
          });
        }

        const dayRow = dayMap.get(dayKey);
        dayRow[record.status] += 1;
        dayRow.total += 1;
      });

      const comparisonClasses = selectedClass ? [selectedClass] : allClasses;
      const classRows = comparisonClasses.map((classDoc) => {
        const id = classDoc._id.toString();
        return classMap.get(id) || {
          id,
          label: classLabel(classDoc),
          present: 0,
          absent: 0,
          late: 0,
          excused: 0,
          total: 0,
        };
      });

      const expected = total.present + total.absent + total.late;
      const attended = total.present + total.late;
      const attendanceRate = expected ? Math.round((attended / expected) * 100) : 0;

      return res.render("admin/attendance/reports", {
        title: "Attendance Reports — Eduvera",
        user: req.user,
        school: req.school,
        fromKey,
        toKey,
        selectedClass,
        classes: allClasses,
        total,
        expected,
        attended,
        attendanceRate,
        classRows,
        dayRows: Array.from(dayMap.values()).sort((a, b) => b.date.localeCompare(a.date)),
      });
    } catch (error) {
      console.error("ATTENDANCE REPORT ERROR:", error);
      return res.status(500).send("Unable to generate attendance reports.");
    }
  },
);

/* =========================================================
   ADMIN: STUDENT ATTENDANCE HISTORY AND AUDIT TRAIL
========================================================= */

router.get(
  "/admin/attendance/student/:studentId",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.studentId)) {
        return res.status(404).send("Student not found.");
      }

      const student = await Student.findOne({
        _id: req.params.studentId,
        school: req.user.school,
      }).lean();

      if (!student) return res.status(404).send("Student not found.");

      const query = {
        school: req.user.school,
        student: student._id,
      };

      const fromKey = isDateKey(req.query.from) ? req.query.from : "";
      const toKey = isDateKey(req.query.to) ? req.query.to : "";

      if (fromKey || toKey) {
        query.date = {};
        if (fromKey) query.date.$gte = toUtcDate(fromKey);
        if (toKey) query.date.$lt = dayAfter(toKey);
      }

      const records = await AttendanceRecord.find(query)
        .populate("class", "name section code")
        .populate("markedBy", "firstName lastName")
        .populate("updatedBy", "firstName lastName")
        .populate("history.changedBy", "firstName lastName role")
        .sort({ date: -1 })
        .lean();

      const studentStats = {
        present: records.filter((record) => record.status === "present").length,
        absent: records.filter((record) => record.status === "absent").length,
        late: records.filter((record) => record.status === "late").length,
        excused: records.filter((record) => record.status === "excused").length,
      };
      const expected = studentStats.present + studentStats.absent + studentStats.late;
      const attendanceRate = expected
        ? Math.round(((studentStats.present + studentStats.late) / expected) * 100)
        : 0;

      return res.render("admin/attendance/history", {
        title: "Student Attendance History — Eduvera",
        user: req.user,
        school: req.school,
        student,
        records,
        studentStats,
        attendanceRate,
        fromKey,
        toKey,
      });
    } catch (error) {
      console.error("STUDENT ATTENDANCE HISTORY ERROR:", error);
      return res.status(500).send("Unable to load this student's attendance history.");
    }
  },
);

/* =========================================================
   ADMIN: OPEN AND SAVE A CLASS REGISTER
========================================================= */

router.get(
  "/admin/attendance/class/:classId",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const classDoc = await getAccessibleClass(req, req.params.classId);
      if (!classDoc) return res.status(404).send("Active class not found.");

      const dateKey = isDateKey(req.query.date) ? req.query.date : todayKey();

      return renderRegister(
        req,
        res,
        classDoc,
        dateKey,
        true,
        { saved: req.query.saved === "1" },
      );
    } catch (error) {
      console.error("ADMIN ATTENDANCE REGISTER ERROR:", error);
      return res.status(500).send("Unable to open this attendance register.");
    }
  },
);

router.post(
  "/admin/attendance/class/:classId",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const classDoc = await getAccessibleClass(req, req.params.classId);
      if (!classDoc) return res.status(404).send("Active class not found.");
      return await saveRegister(req, res, classDoc, true);
    } catch (error) {
      console.error("ADMIN SAVE ATTENDANCE ERROR:", error);
      return res.status(500).send("Unable to save attendance. Please try again.");
    }
  },
);

/* =========================================================
   TEACHER: ASSIGNED CLASS ATTENDANCE
========================================================= */

router.get(
  "/teacher/attendance",
  protect,
  requireRole("teacher"),
  loadSchool,
  async (req, res) => {
    try {
      const classIds = await getTeacherClassIds(req.user.school, req.user._id);
      const classes = classIds.length
        ? await ClassModel.find({
            _id: { $in: classIds },
            school: req.user.school,
            status: "active",
          })
            .populate("classTeacher", "firstName lastName")
            .sort({ name: 1, section: 1 })
            .lean()
        : [];

      return res.render("teacher/attendance/index", {
        title: "My Attendance Classes — Eduvera",
        user: req.user,
        school: req.school,
        classes,
        dateKey: isDateKey(req.query.date) ? req.query.date : todayKey(),
      });
    } catch (error) {
      console.error("TEACHER ATTENDANCE CLASSES ERROR:", error);
      return res.status(500).send("Unable to load your assigned classes.");
    }
  },
);

router.get(
  "/teacher/attendance/class/:classId",
  protect,
  requireRole("teacher"),
  loadSchool,
  async (req, res) => {
    try {
      const classDoc = await getAccessibleClass(req, req.params.classId);
      if (!classDoc) {
        return res.status(403).send("You are not assigned to take attendance for this class.");
      }

      const dateKey = isDateKey(req.query.date) ? req.query.date : todayKey();

      return renderRegister(
        req,
        res,
        classDoc,
        dateKey,
        false,
        { saved: req.query.saved === "1" },
      );
    } catch (error) {
      console.error("TEACHER ATTENDANCE REGISTER ERROR:", error);
      return res.status(500).send("Unable to open this attendance register.");
    }
  },
);

router.post(
  "/teacher/attendance/class/:classId",
  protect,
  requireRole("teacher"),
  loadSchool,
  async (req, res) => {
    try {
      const classDoc = await getAccessibleClass(req, req.params.classId);
      if (!classDoc) {
        return res.status(403).send("You are not assigned to take attendance for this class.");
      }

      return await saveRegister(req, res, classDoc, false);
    } catch (error) {
      console.error("TEACHER SAVE ATTENDANCE ERROR:", error);
      return res.status(500).send("Unable to save attendance. Please try again.");
    }
  },
);

module.exports = router;
