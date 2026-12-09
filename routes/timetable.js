const express = require("express");
const mongoose = require("mongoose");

const School = require("../models/School");
const ClassModel = require("../models/Class");
const ClassSubject = require("../models/ClassSubject");
const TimetablePeriod = require("../models/TimetablePeriod");
const TimetableEntry = require("../models/TimetableEntry");

const { protect, requireRole } = require("../middleware/auth");

const router = express.Router();

const DAYS = [
  { key: "monday", label: "Monday" },
  { key: "tuesday", label: "Tuesday" },
  { key: "wednesday", label: "Wednesday" },
  { key: "thursday", label: "Thursday" },
  { key: "friday", label: "Friday" },
  { key: "saturday", label: "Saturday" },
  { key: "sunday", label: "Sunday" },
];

const DEFAULT_DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday"];
const clean = (value) => String(value || "").trim();
const normalizeRoom = (value) => clean(value).toLowerCase().replace(/\s+/g, " ");
const timeToMinutes = (value) => {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || ""))) return null;
  const parts = value.split(":").map(Number);
  return parts[0] * 60 + parts[1];
};

const getSchoolDays = (school) => {
  const configured = school.timetableSettings?.schoolDays;
  const enabled = Array.isArray(configured) && configured.length ? configured : DEFAULT_DAYS;
  return DAYS.filter((day) => enabled.includes(day.key));
};

const dayLabel = (key) => DAYS.find((day) => day.key === key)?.label || key;

const loadSchool = async (req, res, next) => {
  try {
    if (!req.user?.school) return res.status(401).send("School information is missing.");
    const school = await School.findById(req.user.school);
    if (!school) return res.status(404).send("School not found.");
    req.school = school;
    return next();
  } catch (error) {
    console.error("TIMETABLE LOAD SCHOOL ERROR:", error);
    return res.status(500).send("Unable to load school information.");
  }
};

const getPeriodList = (schoolId) =>
  TimetablePeriod.find({ school: schoolId, isActive: true })
    .sort({ sortOrder: 1, startMinutes: 1 })
    .lean();

const getActiveClasses = (schoolId) =>
  ClassModel.find({ school: schoolId, status: "active" })
    .select("name section code academicSession")
    .sort({ academicSession: -1, name: 1, section: 1 })
    .lean();

const getAssignments = async (schoolId, classId) => {
  if (!classId || !mongoose.isValidObjectId(classId)) return [];
  const assignments = await ClassSubject.find({
    school: schoolId,
    class: classId,
    status: "active",
  })
    .populate("subject", "name code status")
    .populate("teacher", "firstName lastName email isActive role")
    .sort({ createdAt: 1 })
    .lean();

  return assignments.filter(
    (item) => item.subject?.status === "active" &&
      item.teacher?.isActive &&
      item.teacher?.role === "teacher",
  );
};

const getFormData = async (schoolId, classId) => {
  const [classes, allPeriods, assignments] = await Promise.all([
    getActiveClasses(schoolId),
    getPeriodList(schoolId),
    getAssignments(schoolId, classId),
  ]);
  return {
    classes,
    periods: allPeriods.filter((period) => !period.isBreak),
    assignments,
  };
};

const renderEntryForm = async (req, res, options = {}) => {
  const classId = options.classId || options.formData?.classId || "";
  const data = await getFormData(req.user.school, classId);
  return res.status(options.status || 200).render("admin/timetable/entry-form", {
    title: options.entry ? "Edit Timetable Entry — Eduvera" : "Add Timetable Entry — Eduvera",
    user: req.user,
    school: req.school,
    days: getSchoolDays(req.school),
    formData: options.formData || {},
    entry: options.entry || null,
    error: options.error || null,
    ...data,
  });
};

const validatePeriodTimes = async (schoolId, periodFields, excludeId = null) => {
  const startMinutes = timeToMinutes(periodFields.startTime);
  const endMinutes = timeToMinutes(periodFields.endTime);

  if (startMinutes === null || endMinutes === null) {
    return { error: "Enter valid start and end times." };
  }
  if (endMinutes <= startMinutes) {
    return { error: "The period end time must be later than its start time." };
  }

  const filter = { school: schoolId, isActive: true };
  if (excludeId) filter._id = { $ne: excludeId };

  const existing = await TimetablePeriod.find(filter)
    .select("name startMinutes endMinutes")
    .lean();

  const overlap = existing.find(
    (item) => startMinutes < item.endMinutes && endMinutes > item.startMinutes,
  );

  if (overlap) {
    return { error: "This time overlaps with " + overlap.name + ". School periods cannot overlap." };
  }
  return { startMinutes, endMinutes };
};

const validateScheduleConflicts = async ({
  schoolId,
  classId,
  teacherId,
  periodId,
  dayOfWeek,
  academicSession,
  roomKey,
  excludeId = null,
}) => {
  const base = { school: schoolId, academicSession, dayOfWeek, period: periodId };
  if (excludeId) base._id = { $ne: excludeId };

  const [classConflict, teacherConflict, roomConflict] = await Promise.all([
    TimetableEntry.findOne({ ...base, class: classId })
      .populate("class", "name section")
      .lean(),
    TimetableEntry.findOne({ ...base, teacher: teacherId })
      .populate("class", "name section")
      .lean(),
    roomKey
      ? TimetableEntry.findOne({ ...base, roomKey })
          .populate("class", "name section")
          .lean()
      : Promise.resolve(null),
  ]);

  if (classConflict) {
    return "This class already has a lesson scheduled for " + dayLabel(dayOfWeek) + " in this period.";
  }
  if (teacherConflict) {
    const otherClass = teacherConflict.class
      ? teacherConflict.class.name + (teacherConflict.class.section ? " " + teacherConflict.class.section : "")
      : "another class";
    return "The assigned teacher is already teaching " + otherClass + " during this period.";
  }
  if (roomConflict) {
    const otherClass = roomConflict.class
      ? roomConflict.class.name + (roomConflict.class.section ? " " + roomConflict.class.section : "")
      : "another class";
    return "This room is already booked by " + otherClass + " during this period.";
  }
  return null;
};

const getEntryPayload = async (req, entryId = null) => {
  const classId = clean(req.body.classId);
  const dayOfWeek = clean(req.body.dayOfWeek).toLowerCase();
  const periodId = clean(req.body.periodId);
  const classSubjectId = clean(req.body.classSubjectId);
  const room = clean(req.body.room).slice(0, 80);
  const notes = clean(req.body.notes).slice(0, 500);

  if (!mongoose.isValidObjectId(classId)) return { error: "Choose a valid class.", classId };
  if (!mongoose.isValidObjectId(periodId)) return { error: "Choose a valid lesson period.", classId };
  if (!mongoose.isValidObjectId(classSubjectId)) {
    return { error: "Choose a subject and teacher allocation.", classId };
  }
  if (!DAYS.some((day) => day.key === dayOfWeek) ||
      !getSchoolDays(req.school).some((day) => day.key === dayOfWeek)) {
    return { error: "Choose a school day enabled in timetable settings.", classId };
  }

  const [classDoc, period, allocation] = await Promise.all([
    ClassModel.findOne({
      _id: classId,
      school: req.user.school,
      status: "active",
    }),
    TimetablePeriod.findOne({
      _id: periodId,
      school: req.user.school,
      isActive: true,
      isBreak: false,
    }),
    ClassSubject.findOne({
      _id: classSubjectId,
      school: req.user.school,
      class: classId,
      status: "active",
    })
      .populate("subject", "name code status")
      .populate("teacher", "firstName lastName role isActive"),
  ]);

  if (!classDoc) {
    return { error: "The selected class is not active or does not belong to your school.", classId };
  }
  if (!period) {
    return { error: "The selected period is unavailable or is a break period.", classId };
  }
  if (!allocation || !allocation.subject || !allocation.teacher) {
    return {
      error: "This subject allocation has no valid assigned teacher. Assign a teacher in Subject Management first.",
      classId,
    };
  }
  if (allocation.academicSession !== classDoc.academicSession) {
    return { error: "The subject allocation and class must use the same academic session.", classId };
  }
  if (allocation.subject.status !== "active") {
    return { error: "The selected subject is inactive.", classId };
  }
  if (allocation.teacher.role !== "teacher" || !allocation.teacher.isActive) {
    return { error: "The assigned teacher account is inactive or invalid.", classId };
  }

  const roomKey = normalizeRoom(room);
  const conflict = await validateScheduleConflicts({
    schoolId: req.user.school,
    classId: classDoc._id,
    teacherId: allocation.teacher._id,
    periodId: period._id,
    dayOfWeek,
    academicSession: classDoc.academicSession,
    roomKey,
    excludeId: entryId,
  });
  if (conflict) return { error: conflict, classId };

  return {
    classId,
    data: {
      school: req.user.school,
      class: classDoc._id,
      classSubject: allocation._id,
      subject: allocation.subject._id,
      teacher: allocation.teacher._id,
      period: period._id,
      dayOfWeek,
      academicSession: classDoc.academicSession,
      room,
      roomKey,
      notes,
    },
  };
};

/* =========================================================
   ADMIN WEEKLY TIMETABLE
========================================================= */

router.get(
  "/admin/timetable",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const classes = await getActiveClasses(req.user.school);
      const classId = clean(req.query.classId);
      let selectedClass = null;
      let entries = [];
      const periods = await getPeriodList(req.user.school);

      if (classId) {
        if (!mongoose.isValidObjectId(classId)) return res.status(400).send("Invalid class selection.");
        selectedClass = await ClassModel.findOne({
          _id: classId,
          school: req.user.school,
          status: "active",
        }).lean();
        if (!selectedClass) return res.status(404).send("Class not found.");

        entries = await TimetableEntry.find({
          school: req.user.school,
          class: selectedClass._id,
          academicSession: selectedClass.academicSession,
        })
          .populate("subject", "name code")
          .populate("teacher", "firstName lastName")
          .populate("period", "name startTime endTime sortOrder isBreak")
          .sort({ dayOfWeek: 1 })
          .lean();
      }

      return res.render("admin/timetable/index", {
        title: "Timetable Management — Eduvera",
        user: req.user,
        school: req.school,
        classes,
        selectedClass,
        entries,
        periods,
        days: getSchoolDays(req.school),
        saved: req.query.saved === "1",
      });
    } catch (error) {
      console.error("ADMIN TIMETABLE ERROR:", error);
      return res.status(500).send("Unable to load timetable management.");
    }
  },
);

/* =========================================================
   ADMIN: CREATE TIMETABLE ENTRY
========================================================= */

router.get(
  "/admin/timetable/entries/new",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const classId = clean(req.query.classId);
      return await renderEntryForm(req, res, {
        classId,
        formData: {
          classId,
          dayOfWeek: getSchoolDays(req.school).some((day) => day.key === clean(req.query.dayOfWeek).toLowerCase())
            ? clean(req.query.dayOfWeek).toLowerCase()
            : getSchoolDays(req.school)[0]?.key || "monday",
          periodId: clean(req.query.periodId),
        },
      });
    } catch (error) {
      console.error("TIMETABLE NEW FORM ERROR:", error);
      return res.status(500).send("Unable to load timetable entry form.");
    }
  },
);

router.post(
  "/admin/timetable/entries",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const result = await getEntryPayload(req);
      if (result.error) {
        return await renderEntryForm(req, res, {
          status: 400,
          classId: result.classId,
          formData: req.body,
          error: result.error,
        });
      }
      await TimetableEntry.create(result.data);
      return res.redirect("/admin/timetable?classId=" + result.classId + "&saved=1");
    } catch (error) {
      console.error("CREATE TIMETABLE ENTRY ERROR:", error);
      return res.status(error.code === 11000 ? 409 : 500).send(
        error.code === 11000
          ? "This class already has a lesson in that period."
          : "Unable to save the timetable entry.",
      );
    }
  },
);

/* =========================================================
   ADMIN: EDIT AND DELETE TIMETABLE ENTRY
========================================================= */

router.get(
  "/admin/timetable/entries/:id/edit",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).send("Timetable entry not found.");
      const entry = await TimetableEntry.findOne({
        _id: req.params.id,
        school: req.user.school,
      })
        .populate("period", "name")
        .lean();
      if (!entry) return res.status(404).send("Timetable entry not found.");

      const classId = clean(req.query.classId) || entry.class.toString();
      return await renderEntryForm(req, res, {
        classId,
        entry,
        formData: {
          classId,
          classSubjectId: entry.classSubject.toString(),
          dayOfWeek: entry.dayOfWeek,
          periodId: entry.period._id.toString(),
          room: entry.room || "",
          notes: entry.notes || "",
        },
      });
    } catch (error) {
      console.error("TIMETABLE EDIT FORM ERROR:", error);
      return res.status(500).send("Unable to load timetable entry.");
    }
  },
);

router.post(
  "/admin/timetable/entries/:id",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).send("Timetable entry not found.");
      const existing = await TimetableEntry.findOne({
        _id: req.params.id,
        school: req.user.school,
      });
      if (!existing) return res.status(404).send("Timetable entry not found.");

      const result = await getEntryPayload(req, existing._id);
      if (result.error) {
        return await renderEntryForm(req, res, {
          status: 400,
          classId: result.classId,
          entry: existing,
          formData: req.body,
          error: result.error,
        });
      }

      Object.assign(existing, result.data);
      await existing.save();
      return res.redirect("/admin/timetable?classId=" + result.classId + "&saved=1");
    } catch (error) {
      console.error("UPDATE TIMETABLE ENTRY ERROR:", error);
      return res.status(error.code === 11000 ? 409 : 500).send(
        error.code === 11000
          ? "This class already has a lesson in that period."
          : "Unable to update the timetable entry.",
      );
    }
  },
);

router.post(
  "/admin/timetable/entries/:id/delete",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const entry = await TimetableEntry.findOneAndDelete({
        _id: req.params.id,
        school: req.user.school,
      });
      if (!entry) return res.status(404).send("Timetable entry not found.");
      return res.redirect("/admin/timetable?classId=" + entry.class + "&saved=1");
    } catch (error) {
      console.error("DELETE TIMETABLE ENTRY ERROR:", error);
      return res.status(500).send("Unable to remove the timetable entry.");
    }
  },
);

/* =========================================================
   ADMIN: SCHOOL DAYS AND PERIOD MANAGEMENT
========================================================= */

router.get(
  "/admin/timetable/settings",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const periods = await getPeriodList(req.user.school);
      return res.render("admin/timetable/settings", {
        title: "Timetable Settings — Eduvera",
        user: req.user,
        school: req.school,
        days: DAYS,
        selectedDays: getSchoolDays(req.school).map((day) => day.key),
        periods,
        saved: req.query.saved === "1",
      });
    } catch (error) {
      console.error("TIMETABLE SETTINGS ERROR:", error);
      return res.status(500).send("Unable to load timetable settings.");
    }
  },
);

router.post(
  "/admin/timetable/settings/days",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      let selectedDays = req.body.schoolDays || [];
      if (!Array.isArray(selectedDays)) selectedDays = [selectedDays];
      selectedDays = [...new Set(selectedDays.map((day) => clean(day).toLowerCase()))];

      if (!selectedDays.length || selectedDays.some((day) => !DAYS.some((item) => item.key === day))) {
        return res.status(400).send("Select at least one valid school day.");
      }

      const currentSession = req.school.academicSession?.name || "2026/2027";
      const removedDays = getSchoolDays(req.school)
        .map((day) => day.key)
        .filter((day) => !selectedDays.includes(day));

      if (removedDays.length) {
        const scheduled = await TimetableEntry.exists({
          school: req.user.school,
          academicSession: currentSession,
          dayOfWeek: { $in: removedDays },
        });
        if (scheduled) {
          return res.status(409).send(
            "Some selected days already have lessons in the current academic session. Move or remove those lessons before disabling the days.",
          );
        }
      }

      req.school.timetableSettings = {
        schoolDays: DAYS.filter((day) => selectedDays.includes(day.key)).map((day) => day.key),
      };
      await req.school.save();
      return res.redirect("/admin/timetable/settings?saved=1");
    } catch (error) {
      console.error("UPDATE SCHOOL DAYS ERROR:", error);
      return res.status(500).send("Unable to update school days.");
    }
  },
);

router.post(
  "/admin/timetable/periods",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const name = clean(req.body.name);
      const startTime = clean(req.body.startTime);
      const endTime = clean(req.body.endTime);
      const sortOrder = Number(req.body.sortOrder);
      const isBreak = req.body.isBreak === "on";

      if (!name || !Number.isInteger(sortOrder) || sortOrder < 1) {
        return res.status(400).send("Enter a period name and a positive order number.");
      }

      const timeCheck = await validatePeriodTimes(req.user.school, { startTime, endTime });
      if (timeCheck.error) return res.status(400).send(timeCheck.error);

      await TimetablePeriod.create({
        school: req.user.school,
        name,
        startTime,
        endTime,
        startMinutes: timeCheck.startMinutes,
        endMinutes: timeCheck.endMinutes,
        sortOrder,
        isBreak,
      });
      return res.redirect("/admin/timetable/settings?saved=1");
    } catch (error) {
      console.error("CREATE TIMETABLE PERIOD ERROR:", error);
      return res.status(error.code === 11000 ? 409 : 500).send(
        error.code === 11000
          ? "A period with that name or order already exists."
          : "Unable to create the timetable period.",
      );
    }
  },
);

router.post(
  "/admin/timetable/periods/:id",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).send("Period not found.");
      const period = await TimetablePeriod.findOne({
        _id: req.params.id,
        school: req.user.school,
        isActive: true,
      });
      if (!period) return res.status(404).send("Period not found.");

      const name = clean(req.body.name);
      const startTime = clean(req.body.startTime);
      const endTime = clean(req.body.endTime);
      const sortOrder = Number(req.body.sortOrder);
      const isBreak = req.body.isBreak === "on";

      if (!name || !Number.isInteger(sortOrder) || sortOrder < 1) {
        return res.status(400).send("Enter a period name and a positive order number.");
      }

      if (isBreak) {
        const used = await TimetableEntry.exists({
          school: req.user.school,
          period: period._id,
        });
        if (used) {
          return res.status(409).send(
            "This period contains scheduled lessons. Move or remove them before converting it to a break.",
          );
        }
      }

      const timeCheck = await validatePeriodTimes(
        req.user.school,
        { startTime, endTime },
        period._id,
      );
      if (timeCheck.error) return res.status(400).send(timeCheck.error);

      Object.assign(period, {
        name,
        startTime,
        endTime,
        startMinutes: timeCheck.startMinutes,
        endMinutes: timeCheck.endMinutes,
        sortOrder,
        isBreak,
      });
      await period.save();
      return res.redirect("/admin/timetable/settings?saved=1");
    } catch (error) {
      console.error("UPDATE TIMETABLE PERIOD ERROR:", error);
      return res.status(error.code === 11000 ? 409 : 500).send(
        error.code === 11000
          ? "A period with that name or order already exists."
          : "Unable to update the timetable period.",
      );
    }
  },
);

router.post(
  "/admin/timetable/periods/:id/delete",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).send("Period not found.");
      const period = await TimetablePeriod.findOne({
        _id: req.params.id,
        school: req.user.school,
      });
      if (!period) return res.status(404).send("Period not found.");

      const usageCount = await TimetableEntry.countDocuments({
        school: req.user.school,
        period: period._id,
      });
      if (usageCount) {
        return res.status(409).send(
          "This period is used by " + usageCount + " timetable lesson(s). Remove or move those lessons first.",
        );
      }

      await period.deleteOne();
      return res.redirect("/admin/timetable/settings?saved=1");
    } catch (error) {
      console.error("DELETE TIMETABLE PERIOD ERROR:", error);
      return res.status(500).send("Unable to delete the timetable period.");
    }
  },
);

/* =========================================================
   TEACHER: PERSONAL WEEKLY TIMETABLE
========================================================= */

router.get(
  "/teacher/timetable",
  protect,
  requireRole("teacher"),
  loadSchool,
  async (req, res) => {
    try {
      const academicSession = req.school.academicSession?.name || "2026/2027";
      const [periods, entries] = await Promise.all([
        getPeriodList(req.user.school),
        TimetableEntry.find({
          school: req.user.school,
          teacher: req.user._id,
          academicSession,
        })
          .populate("class", "name section code")
          .populate("subject", "name code")
          .populate("period", "name startTime endTime sortOrder isBreak")
          .sort({ dayOfWeek: 1 })
          .lean(),
      ]);

      return res.render("teacher/timetable/index", {
        title: "My Timetable — Eduvera",
        user: req.user,
        school: req.school,
        days: getSchoolDays(req.school),
        periods,
        entries,
        academicSession,
      });
    } catch (error) {
      console.error("TEACHER TIMETABLE ERROR:", error);
      return res.status(500).send("Unable to load your timetable.");
    }
  },
);

module.exports = router;
