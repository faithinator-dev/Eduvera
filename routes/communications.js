const express = require("express");
const mongoose = require("mongoose");

const School = require("../models/School");
const User = require("../models/User");
const Student = require("../models/Student");
const ClassModel = require("../models/Class");
const ClassSubject = require("../models/ClassSubject");
const ParentStudent = require("../models/ParentStudent");
const Announcement = require("../models/Announcement");
const Notification = require("../models/Notification");
const CommunicationThread = require("../models/CommunicationThread");
const CommunicationMessage = require("../models/CommunicationMessage");

const { protect, requireRole } = require("../middleware/auth");

const router = express.Router();

const ROLE_PATHS = {
  school_admin: "/admin",
  school_super_admin: "/admin",
  teacher: "/teacher",
  student: "/student",
  parent: "/parent",
};
const AUDIENCE_ROLES = ["school_admin", "teacher", "student", "parent"];
const ANNOUNCEMENT_CATEGORIES = [
  "general",
  "academic",
  "attendance",
  "finance",
  "event",
  "urgent",
];
const clean = (value) => String(value ?? "").trim();
const isId = (value) => mongoose.isValidObjectId(value);

const requireFirstLoginComplete = (req, res, next) => {
  if (["student", "parent"].includes(req.user.role) && req.user.mustChangePassword) {
    return res.redirect("/account/password?required=1");
  }
  return next();
};

const getSchool = (schoolId) => School.findById(schoolId);

const safeClassLabel = (classItem) => {
  if (!classItem) return "Class not assigned";
  return classItem.name + (classItem.section ? " " + classItem.section : "");
};

const roleName = (role) => ({
  school_admin: "School administrator",
  teacher: "Teacher",
  student: "Student",
  parent: "Parent / guardian",
}[role] || role);

const notificationLink = (role) =>
  (ROLE_PATHS[role] || "/") + "/communications";

const appendNotification = async ({
  school,
  recipient,
  sender = null,
  type,
  title,
  body,
  link = "",
  announcement = null,
  thread = null,
}) => Notification.create({
  school,
  recipient,
  sender,
  type,
  title,
  body,
  link,
  announcement,
  thread,
});

const announcementRecipientIds = async (announcement) => {
  const roles = announcement.audienceRoles || [];
  const classIds = announcement.classes || [];
  let candidateIds = [];

  if (!classIds.length) {
    const users = await User.find({
      school: announcement.school,
      role: { $in: roles },
      isActive: true,
    }).select("_id").lean();
    return [...new Set(users.map((user) => user._id.toString()))];
  }

  const classes = await ClassModel.find({
    _id: { $in: classIds },
    school: announcement.school,
  }).select("_id classTeacher").lean();
  const validClassIds = classes.map((item) => item._id);

  if (!validClassIds.length) return [];

  const students = await Student.find({
    school: announcement.school,
    class: { $in: validClassIds },
    status: "active",
  }).select("_id portalUser").lean();
  const studentIds = students.map((item) => item._id);

  if (roles.includes("student")) {
    candidateIds.push(
      ...students.filter((item) => item.portalUser).map((item) => item.portalUser),
    );
  }

  if (roles.includes("parent") && studentIds.length) {
    const parentLinks = await ParentStudent.find({
      school: announcement.school,
      student: { $in: studentIds },
      status: "active",
    }).select("parent").lean();
    candidateIds.push(...parentLinks.map((item) => item.parent));
  }

  if (roles.includes("teacher")) {
    candidateIds.push(...classes.map((item) => item.classTeacher).filter(Boolean));
    const assignments = await ClassSubject.find({
      school: announcement.school,
      class: { $in: validClassIds },
      status: "active",
    }).select("teacher").lean();
    candidateIds.push(...assignments.map((item) => item.teacher));
  }

  if (roles.includes("school_admin")) {
    const admins = await User.find({
      school: announcement.school,
      role: { $in: ["school_admin", "school_super_admin"] },
      isActive: true,
    }).select("_id").lean();
    candidateIds.push(...admins.map((item) => item._id));
  }

  const uniqueIds = [...new Set(candidateIds.filter(Boolean).map((id) => id.toString()))];
  if (!uniqueIds.length) return [];

  const recipients = await User.find({
    _id: { $in: uniqueIds },
    school: announcement.school,
    role: { $in: roles },
    isActive: true,
  }).select("_id").lean();

  return recipients.map((item) => item._id.toString());
};

const publishAnnouncement = async (announcement, actorId) => {
  if (announcement.status !== "draft") {
    const error = new Error("Only draft announcements can be published.");
    error.statusCode = 409;
    throw error;
  }

  announcement.status = "published";
  announcement.publishedAt = new Date();
  announcement.publishedBy = actorId;

  const recipientIds = await announcementRecipientIds(announcement);
  announcement.recipientCount = recipientIds.length;
  await announcement.save();

  if (recipientIds.length) {
    const recipientUsers = await User.find({
      _id: { $in: recipientIds },
      school: announcement.school,
      isActive: true,
    }).select("_id role").lean();

    const notifications = recipientUsers.map((recipient) => ({
      school: announcement.school,
      recipient: recipient._id,
      sender: actorId,
      type: "announcement",
      title: announcement.title,
      body: announcement.body,
      link: notificationLink(recipient.role),
      announcement: announcement._id,
      expiresAt: announcement.expiresAt || null,
    }));
    if (notifications.length) {
      await Notification.insertMany(notifications, { ordered: false });
    }
  }

  return recipientIds.length;
};

const createThreadMessage = async ({
  school,
  sender,
  recipient,
  student = null,
  subject,
  body,
}) => {
  const thread = await CommunicationThread.create({
    school,
    subject,
    student,
    participants: [sender._id, recipient._id],
    createdBy: sender._id,
    lastMessageAt: new Date(),
    lastMessagePreview: body.slice(0, 180),
    status: "open",
  });

  await CommunicationMessage.create({
    school,
    thread: thread._id,
    sender: sender._id,
    body,
    readBy: [{ user: sender._id, readAt: new Date() }],
  });

  await appendNotification({
    school,
    recipient: recipient._id,
    sender: sender._id,
    type: "message",
    title: "New message: " + subject,
    body: body.slice(0, 280),
    link: notificationLink(recipient.role) + "/threads/" + thread._id,
    thread: thread._id,
  });

  return thread;
};

const getContactOptions = async (req) => {
  const role = req.user.role;

  if (role === "school_admin" || role === "school_super_admin") {
    const users = await User.find({
      school: req.user.school,
      _id: { $ne: req.user._id },
      isActive: true,
    })
      .select("firstName lastName email role")
      .sort({ role: 1, firstName: 1 })
      .lean();
    return { mode: "admin", userOptions: users };
  }

  if (role === "student") {
    const student = await Student.findOne({
      school: req.user.school,
      portalUser: req.user._id,
      status: "active",
    }).populate("class", "name section classTeacher");
    const teacher = student?.class?.classTeacher
      ? await User.findOne({
          _id: student.class.classTeacher,
          school: req.user.school,
          role: "teacher",
          isActive: true,
        }).select("firstName lastName").lean()
      : null;
    return {
      mode: "student",
      contactChildren: student ? [{
        _id: student._id,
        name: [student.firstName, student.middleName, student.lastName].filter(Boolean).join(" "),
        className: safeClassLabel(student.class),
        teacherName: teacher ? teacher.firstName + " " + teacher.lastName : "",
      }] : [],
    };
  }

  if (role === "parent") {
    const links = await ParentStudent.find({
      school: req.user.school,
      parent: req.user._id,
      status: "active",
    })
      .populate({
        path: "student",
        match: { status: "active" },
        populate: { path: "class", select: "name section classTeacher" },
      })
      .lean();

    const contactChildren = [];
    for (const link of links) {
      if (!link.student) continue;
      const teacher = link.student.class?.classTeacher
        ? await User.findOne({
            _id: link.student.class.classTeacher,
            school: req.user.school,
            role: "teacher",
            isActive: true,
          }).select("firstName lastName").lean()
        : null;
      contactChildren.push({
        _id: link.student._id,
        name: [link.student.firstName, link.student.middleName, link.student.lastName].filter(Boolean).join(" "),
        className: safeClassLabel(link.student.class),
        teacherName: teacher ? teacher.firstName + " " + teacher.lastName : "",
      });
    }

    return { mode: "parent", contactChildren };
  }

  if (role === "teacher") {
    const [ledClasses, allocations] = await Promise.all([
      ClassModel.find({
        school: req.user.school,
        classTeacher: req.user._id,
      }).select("_id").lean(),
      ClassSubject.find({
        school: req.user.school,
        teacher: req.user._id,
        status: "active",
      }).select("class").lean(),
    ]);
    const classIds = [...new Set([
      ...ledClasses.map((item) => item._id.toString()),
      ...allocations.map((item) => item.class.toString()),
    ])].map((id) => new mongoose.Types.ObjectId(id));

    if (!classIds.length) return { mode: "teacher", contactOptions: [] };

    const students = await Student.find({
      school: req.user.school,
      class: { $in: classIds },
      status: "active",
    })
      .select("firstName middleName lastName admissionNumber class")
      .populate("class", "name section")
      .lean();

    const links = students.length
      ? await ParentStudent.find({
          school: req.user.school,
          student: { $in: students.map((item) => item._id) },
          status: "active",
        }).populate("parent", "firstName lastName email role isActive").lean()
      : [];

    const studentMap = new Map(students.map((item) => [item._id.toString(), item]));
    const contactOptions = links
      .filter((link) => link.parent && link.parent.isActive)
      .map((link) => {
        const student = studentMap.get(link.student.toString());
        return {
          studentId: link.student.toString(),
          recipientId: link.parent._id.toString(),
          value: link.student.toString() + "|" + link.parent._id.toString(),
          label: [student?.firstName, student?.lastName].filter(Boolean).join(" ") +
            " · " + (link.parent.firstName + " " + link.parent.lastName) +
            " · " + safeClassLabel(student?.class),
        };
      });

    return { mode: "teacher", contactOptions };
  }

  return {};
};

const renderInbox = async (req, res, options = {}) => {
  try {
    const school = await getSchool(req.user.school);
    if (!school) return res.status(404).send("School not found.");

    const [notifications, threads, contactData, unreadCount] = await Promise.all([
      Notification.find({
        school: req.user.school,
        recipient: req.user._id,
        $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
      })
        .sort({ createdAt: -1 })
        .limit(60)
        .lean(),
      CommunicationThread.find({
        school: req.user.school,
        participants: req.user._id,
      })
        .populate("participants", "firstName lastName role")
        .populate("student", "firstName lastName admissionNumber")
        .sort({ lastMessageAt: -1 })
        .limit(60)
        .lean(),
      getContactOptions(req),
      Notification.countDocuments({
        school: req.user.school,
        recipient: req.user._id,
        isRead: false,
        $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
      }),
    ]);
    const rootPath = ROLE_PATHS[req.user.role];

    return res.render("portal/communications", {
      title: "Communications & Notifications — Eduvera",
      user: req.user,
      school,
      rootPath,
      notifications,
      unreadCount,
      threads,
      contactData,
      error: options.error || null,
      success: options.success || null,
      roleName,
    });
  } catch (error) {
    console.error("COMMUNICATION INBOX ERROR:", error);
    return res.status(500).send("Unable to load communications.");
  }
};

const renderThread = async (req, res) => {
  try {
    const school = await getSchool(req.user.school);
    if (!school) return res.status(404).send("School not found.");

    const thread = await CommunicationThread.findOne({
      _id: req.params.id,
      school: req.user.school,
      participants: req.user._id,
    })
      .populate("participants", "firstName lastName role")
      .populate("student", "firstName middleName lastName admissionNumber")
      .lean();

    if (!thread) return res.status(404).send("Conversation not found.");

    const messages = await CommunicationMessage.find({
      school: req.user.school,
      thread: thread._id,
    })
      .populate("sender", "firstName lastName role")
      .populate("readBy.user", "firstName lastName")
      .sort({ createdAt: 1 })
      .lean();

    await CommunicationMessage.updateMany(
      {
        school: req.user.school,
        thread: thread._id,
        sender: { $ne: req.user._id },
        "readBy.user": { $ne: req.user._id },
      },
      {
        $push: {
          readBy: { user: req.user._id, readAt: new Date() },
        },
      },
    );

    await Notification.updateMany(
      {
        school: req.user.school,
        recipient: req.user._id,
        thread: thread._id,
        isRead: false,
      },
      { $set: { isRead: true, readAt: new Date() } },
    );

    return res.render("portal/thread", {
      title: thread.subject + " — Communications",
      user: req.user,
      school,
      rootPath: ROLE_PATHS[req.user.role],
      thread,
      messages,
      error: null,
    });
  } catch (error) {
    console.error("COMMUNICATION THREAD ERROR:", error);
    return res.status(500).send("Unable to load this conversation.");
  }
};

const resolveNewThreadRecipient = async (req) => {
  const role = req.user.role;
  const body = req.body;

  if (role === "school_admin" || role === "school_super_admin") {
    if (!isId(body.recipientUserId)) {
      throw Object.assign(new Error("Choose a recipient in your school."), { statusCode: 400 });
    }
    const recipient = await User.findOne({
      _id: body.recipientUserId,
      school: req.user.school,
      isActive: true,
    });
    if (!recipient || recipient._id.toString() === req.user._id.toString()) {
      throw Object.assign(new Error("The selected recipient is unavailable."), { statusCode: 404 });
    }

    let student = null;
    if (clean(body.studentId)) {
      if (!isId(body.studentId)) {
        throw Object.assign(new Error("The selected student record is invalid."), { statusCode: 400 });
      }
      student = await Student.findOne({
        _id: body.studentId,
        school: req.user.school,
      });
      if (!student) throw Object.assign(new Error("Student not found."), { statusCode: 404 });
    }
    return { recipient, student };
  }

  if (role === "parent") {
    if (!isId(body.studentId)) {
      throw Object.assign(new Error("Choose a linked student."), { statusCode: 400 });
    }
    const link = await ParentStudent.findOne({
      school: req.user.school,
      parent: req.user._id,
      student: body.studentId,
      status: "active",
    });
    if (!link) throw Object.assign(new Error("That student is not linked to your parent account."), { statusCode: 403 });

    const student = await Student.findOne({
      _id: body.studentId,
      school: req.user.school,
      status: "active",
    }).populate("class", "classTeacher");
    if (!student) throw Object.assign(new Error("Student record not found."), { statusCode: 404 });

    const recipient = student.class?.classTeacher
      ? await User.findOne({
          _id: student.class.classTeacher,
          school: req.user.school,
          role: "teacher",
          isActive: true,
        })
      : null;
    if (!recipient) {
      throw Object.assign(new Error("This student has no active class teacher assigned. Contact the school administrator."), { statusCode: 409 });
    }
    return { recipient, student };
  }

  if (role === "student") {
    const student = await Student.findOne({
      school: req.user.school,
      portalUser: req.user._id,
      status: "active",
    }).populate("class", "classTeacher");
    if (!student) throw Object.assign(new Error("Student record not found."), { statusCode: 404 });

    const recipient = student.class?.classTeacher
      ? await User.findOne({
          _id: student.class.classTeacher,
          school: req.user.school,
          role: "teacher",
          isActive: true,
        })
      : null;
    if (!recipient) {
      throw Object.assign(new Error("Your class has no active class teacher assigned. Contact the school administrator."), { statusCode: 409 });
    }
    return { recipient, student };
  }

  if (role === "teacher") {
    const contactKey = clean(body.contactKey);
    const [studentId, parentId] = contactKey.split("|");
    if (!isId(studentId) || !isId(parentId)) {
      throw Object.assign(new Error("Choose a parent linked to one of your assigned students."), { statusCode: 400 });
    }

    const student = await Student.findOne({
      _id: studentId,
      school: req.user.school,
      status: "active",
    });
    if (!student?.class) throw Object.assign(new Error("Student has no active class assignment."), { statusCode: 404 });

    const [isClassTeacher, subjectAssignment, link] = await Promise.all([
      ClassModel.exists({
        _id: student.class,
        school: req.user.school,
        classTeacher: req.user._id,
      }),
      ClassSubject.exists({
        school: req.user.school,
        class: student.class,
        teacher: req.user._id,
        status: "active",
      }),
      ParentStudent.findOne({
        school: req.user.school,
        student: student._id,
        parent: parentId,
        status: "active",
      }),
    ]);

    if (!isClassTeacher && !subjectAssignment) {
      throw Object.assign(new Error("You are not assigned to this student's class."), { statusCode: 403 });
    }
    if (!link) throw Object.assign(new Error("That parent is not linked to the selected student."), { statusCode: 403 });

    const recipient = await User.findOne({
      _id: parentId,
      school: req.user.school,
      role: "parent",
      isActive: true,
    });
    if (!recipient) throw Object.assign(new Error("Parent account is unavailable."), { statusCode: 404 });
    return { recipient, student };
  }

  throw Object.assign(new Error("This account cannot start a conversation."), { statusCode: 403 });
};

/* =========================================================
   SCHOOL ADMIN ANNOUNCEMENTS
========================================================= */

router.get(
  "/admin/communications",
  protect,
  requireRole("school_admin"),
  async (req, res) => {
    try {
      const [school, announcements, notifications, threads, userOptions, studentOptions, unreadCount] = await Promise.all([
        getSchool(req.user.school),
        Announcement.find({ school: req.user.school })
          .populate("createdBy", "firstName lastName")
          .sort({ createdAt: -1 })
          .limit(60)
          .lean(),
        Notification.find({
          school: req.user.school,
          recipient: req.user._id,
          $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
        }).sort({ createdAt: -1 }).limit(15).lean(),
        CommunicationThread.find({
          school: req.user.school,
          participants: req.user._id,
        }).populate("participants", "firstName lastName role")
          .populate("student", "firstName lastName admissionNumber")
          .sort({ lastMessageAt: -1 }).limit(20).lean(),
        User.find({
          school: req.user.school,
          _id: { $ne: req.user._id },
          isActive: true,
        }).select("firstName lastName email role").sort({ role: 1, firstName: 1 }).lean(),
        Student.find({
          school: req.user.school,
        }).select("firstName lastName admissionNumber").sort({ firstName: 1 }).lean(),
        Notification.countDocuments({
          school: req.user.school,
          recipient: req.user._id,
          isRead: false,
          $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
        }),
      ]);

      if (!school) return res.status(404).send("School not found.");

      return res.render("admin/communications/index", {
        title: "Communications & Notifications — Eduvera",
        user: req.user,
        school,
        announcements,
        notifications,
        threads,
        userOptions,
        studentOptions,
        query: req.query,
        unreadCount,
      });
    } catch (error) {
      console.error("ADMIN COMMUNICATIONS ERROR:", error);
      return res.status(500).send("Unable to load communications.");
    }
  },
);

router.get(
  "/admin/communications/new",
  protect,
  requireRole("school_admin"),
  async (req, res) => {
    try {
      const [school, classes] = await Promise.all([
        getSchool(req.user.school),
        ClassModel.find({ school: req.user.school, status: "active" })
          .select("name section academicSession")
          .sort({ name: 1, section: 1 })
          .lean(),
      ]);
      return res.render("admin/communications/new", {
        title: "Create announcement — Eduvera",
        user: req.user,
        school,
        classes,
        error: null,
        formData: {
          category: "general",
          priority: "normal",
          audienceRoles: ["teacher", "student", "parent"],
        },
      });
    } catch (error) {
      console.error("NEW ANNOUNCEMENT PAGE ERROR:", error);
      return res.status(500).send("Unable to open the announcement form.");
    }
  },
);

router.post(
  "/admin/communications/announcements",
  protect,
  requireRole("school_admin"),
  async (req, res) => {
    try {
      const title = clean(req.body.title).slice(0, 140);
      const body = clean(req.body.body).slice(0, 12000);
      const category = clean(req.body.category);
      const priority = clean(req.body.priority);
      const rolesRaw = Array.isArray(req.body.audienceRoles)
        ? req.body.audienceRoles
        : req.body.audienceRoles ? [req.body.audienceRoles] : [];
      const audienceRoles = [...new Set(rolesRaw.filter((role) => AUDIENCE_ROLES.includes(role)))];
      const classesRaw = Array.isArray(req.body.classes)
        ? req.body.classes
        : req.body.classes ? [req.body.classes] : [];
      const classes = [...new Set(classesRaw.filter(isId))];
      const expiresAtValue = clean(req.body.expiresAt);
      const expiresAt = expiresAtValue ? new Date(expiresAtValue + "T23:59:59.999Z") : null;

      if (!title || !body || !ANNOUNCEMENT_CATEGORIES.includes(category) ||
          !["normal", "important", "urgent"].includes(priority) || !audienceRoles.length) {
        return res.status(400).send("Enter a title and message, select a category, priority and at least one audience.");
      }

      if (classes.length) {
        const count = await ClassModel.countDocuments({
          school: req.user.school,
          _id: { $in: classes },
        });
        if (count !== classes.length) {
          return res.status(400).send("One or more selected classes do not belong to this school.");
        }
      }

      if (expiresAtValue && Number.isNaN(expiresAt.getTime())) {
        return res.status(400).send("Enter a valid announcement expiry date.");
      }

      const announcement = await Announcement.create({
        school: req.user.school,
        title,
        body,
        category,
        priority,
        audienceRoles,
        classes,
        expiresAt,
        status: "draft",
        createdBy: req.user._id,
      });

      return res.redirect("/admin/communications?created=1");
    } catch (error) {
      console.error("CREATE ANNOUNCEMENT ERROR:", error);
      return res.status(500).send("Unable to create this announcement.");
    }
  },
);

router.post(
  "/admin/communications/announcements/:id/publish",
  protect,
  requireRole("school_admin"),
  async (req, res) => {
    try {
      if (!isId(req.params.id)) return res.status(404).send("Announcement not found.");
      const announcement = await Announcement.findOne({
        _id: req.params.id,
        school: req.user.school,
      });
      if (!announcement) return res.status(404).send("Announcement not found.");

      const recipientCount = await publishAnnouncement(announcement, req.user._id);
      return res.redirect("/admin/communications?published=" + recipientCount);
    } catch (error) {
      console.error("PUBLISH ANNOUNCEMENT ERROR:", error);
      return res.status(error.statusCode || 500).send(
        error.statusCode ? error.message : "Unable to publish this announcement.",
      );
    }
  },
);

/* =========================================================
   ROLE-SCOPED INBOXES AND DIRECT COMMUNICATION
========================================================= */

const ROLE_ROUTES = [
  { prefix: "/admin", role: "school_admin" },
  { prefix: "/teacher", role: "teacher" },
  { prefix: "/student", role: "student" },
  { prefix: "/parent", role: "parent" },
];

for (const route of ROLE_ROUTES) {
  router.get(
    route.prefix + "/communications",
    protect,
    requireRole(route.role),
    requireFirstLoginComplete,
    (req, res) => renderInbox(req, res),
  );

  router.get(
    route.prefix + "/communications/threads/:id",
    protect,
    requireRole(route.role),
    requireFirstLoginComplete,
    (req, res) => renderThread(req, res),
  );

  router.post(
    route.prefix + "/communications/threads",
    protect,
    requireRole(route.role),
    requireFirstLoginComplete,
    async (req, res) => {
      try {
        const subject = clean(req.body.subject).slice(0, 160);
        const body = clean(req.body.body).slice(0, 8000);
        if (!subject || !body) {
          return res.status(400).send("A subject and message are required.");
        }

        const { recipient, student } = await resolveNewThreadRecipient(req);
        if (!recipient) return res.status(409).send("No valid recipient is available.");

        const thread = await createThreadMessage({
          school: req.user.school,
          sender: req.user,
          recipient,
          student: student?._id || null,
          subject,
          body,
        });

        return res.redirect(route.prefix + "/communications/threads/" + thread._id);
      } catch (error) {
        console.error("CREATE COMMUNICATION THREAD ERROR:", error);
        return res.status(error.statusCode || 500).send(
          error.statusCode ? error.message : "Unable to start this conversation.",
        );
      }
    },
  );

  router.post(
    route.prefix + "/communications/threads/:id/messages",
    protect,
    requireRole(route.role),
    requireFirstLoginComplete,
    async (req, res) => {
      try {
        if (!isId(req.params.id)) return res.status(404).send("Conversation not found.");
        const body = clean(req.body.body).slice(0, 8000);
        if (!body) return res.status(400).send("Enter a message before sending.");

        const thread = await CommunicationThread.findOne({
          _id: req.params.id,
          school: req.user.school,
          participants: req.user._id,
          status: "open",
        });
        if (!thread) return res.status(404).send("Conversation not found or closed.");

        const recipients = thread.participants.filter(
          (participant) => participant.toString() !== req.user._id.toString(),
        );
        if (!recipients.length) return res.status(409).send("This conversation has no other participant.");

        const message = await CommunicationMessage.create({
          school: req.user.school,
          thread: thread._id,
          sender: req.user._id,
          body,
          readBy: [{ user: req.user._id, readAt: new Date() }],
        });

        thread.lastMessageAt = message.createdAt;
        thread.lastMessagePreview = body.slice(0, 180);
        await thread.save();

        const recipientUsers = await User.find({
          _id: { $in: recipients },
          school: req.user.school,
          isActive: true,
        }).select("_id role").lean();

        if (recipientUsers.length) {
          await Notification.insertMany(
            recipientUsers.map((recipient) => ({
              school: req.user.school,
              recipient: recipient._id,
              sender: req.user._id,
              type: "message",
              title: "New reply: " + thread.subject,
              body: body.slice(0, 280),
              link: notificationLink(recipient.role) + "/threads/" + thread._id,
              thread: thread._id,
            })),
            { ordered: false },
          );
        }

        return res.redirect(route.prefix + "/communications/threads/" + thread._id);
      } catch (error) {
        console.error("SEND COMMUNICATION MESSAGE ERROR:", error);
        return res.status(500).send("Unable to send this message.");
      }
    },
  );

  router.post(
    route.prefix + "/notifications/:id/read",
    protect,
    requireRole(route.role),
    requireFirstLoginComplete,
    async (req, res) => {
      try {
        if (!isId(req.params.id)) return res.status(404).send("Notification not found.");
        await Notification.updateOne(
          {
            _id: req.params.id,
            school: req.user.school,
            recipient: req.user._id,
          },
          { $set: { isRead: true, readAt: new Date() } },
        );
        return res.redirect(route.prefix + "/communications");
      } catch (error) {
        console.error("MARK NOTIFICATION READ ERROR:", error);
        return res.status(500).send("Unable to update this notification.");
      }
    },
  );

  router.post(
    route.prefix + "/notifications/read-all",
    protect,
    requireRole(route.role),
    requireFirstLoginComplete,
    async (req, res) => {
      try {
        await Notification.updateMany(
          {
            school: req.user.school,
            recipient: req.user._id,
            isRead: false,
          },
          { $set: { isRead: true, readAt: new Date() } },
        );
        return res.redirect(route.prefix + "/communications");
      } catch (error) {
        console.error("MARK ALL NOTIFICATIONS READ ERROR:", error);
        return res.status(500).send("Unable to update notifications.");
      }
    },
  );
}

module.exports = router;
