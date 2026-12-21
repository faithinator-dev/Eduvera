const express = require("express");
const mongoose = require("mongoose");
const School = require("../models/School");
const Student = require("../models/Student");
const ClassModel = require("../models/Class");
const AcademicSession = require("../models/AcademicSession");
const AcademicTerm = require("../models/AcademicTerm");
const StudentPromotion = require("../models/StudentPromotion");
const Hostel = require("../models/Hostel");
const HostelRoom = require("../models/HostelRoom");
const HostelAllocation = require("../models/HostelAllocation");
const TransportBus = require("../models/TransportBus");
const TransportRoute = require("../models/TransportRoute");
const TransportAllocation = require("../models/TransportAllocation");
const { protect, requireRole } = require("../middleware/auth");
const { RESERVED_SUBDOMAINS } = require("../middleware/tenant");

const router = express.Router();
const clean = (value) => String(value ?? "").trim();
const validId = (value) => mongoose.isValidObjectId(value);
const dateValue = (value) => value ? new Date(value) : null;
const fail = (res, message, status = 400) => res.status(status).send(message);

const loadSchool = async (req, res, next) => {
  try {
    if (!req.user?.school) return fail(res, "Your account is not linked to a school.", 401);
    req.school = await School.findById(req.user.school);
    if (!req.school) return fail(res, "School not found.", 404);
    next();
  } catch (error) {
    console.error("OPERATIONS SCHOOL LOAD:", error);
    return fail(res, "Unable to load school settings.", 500);
  }
};

const renderOperations = async (req, res, notice = "") => {
  const schoolId = req.user.school;
  const [sessions, terms, classes, students, promotions, hostels, rooms, allocations] = await Promise.all([
    AcademicSession.find({ school: schoolId }).sort({ startDate: -1 }).lean(),
    AcademicTerm.find({ school: schoolId }).populate("session", "name").sort({ startDate: -1 }).lean(),
    ClassModel.find({ school: schoolId, status: "active" }).sort({ academicSession: -1, name: 1 }).lean(),
    Student.find({ school: schoolId, status: "active" }).populate("class", "name section academicSession").sort({ lastName: 1, firstName: 1 }).lean(),
    StudentPromotion.find({ school: schoolId }).populate("student", "firstName lastName admissionNumber").sort({ promotedAt: -1 }).limit(30).lean(),
    Hostel.find({ school: schoolId }).sort({ name: 1 }).lean(),
    HostelRoom.find({ school: schoolId }).populate("hostel", "name gender").sort({ name: 1 }).lean(),
    HostelAllocation.find({ school: schoolId, status: "active" }).populate("student", "firstName lastName admissionNumber gender").populate("hostel", "name").populate("room", "name").sort({ createdAt: -1 }).lean()
  ]);
  const occupancy = {};
  for (const allocation of allocations) {
    const key = String(allocation.room?._id || allocation.room);
    occupancy[key] = (occupancy[key] || 0) + 1;
  }
  return res.render("admin/operations/index", {
    title: "School Settings & Academic Calendar — Eduvera",
    user: req.user, school: req.school, sessions, terms, classes, students,
    promotions, hostels, rooms, allocations, occupancy, notice,
    currentSession: req.school.academicSession?.name || ""
  });
};

router.get("/operations", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try { return await renderOperations(req, res, clean(req.query.notice)); }
  catch (error) { console.error("OPERATIONS PAGE:", error); return fail(res, "Unable to load school operations.", 500); }
});

router.post("/operations/settings", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    const { name, email, phone, address, state, country, schoolDays } = req.body;
    if (!clean(name) || !clean(email)) return fail(res, "School name and email are required.");

    const currentSubdomain = String(req.school.subdomain || req.school.slug || "").toLowerCase();
    const requestedSubdomain = clean(req.body.subdomain).toLowerCase();

    if (requestedSubdomain && requestedSubdomain !== currentSubdomain) {
      if (req.user.role !== "school_super_admin") {
        return fail(res, "Only a school proprietor or authorised board Super Admin can change the school address.", 403);
      }

      if (
        !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(requestedSubdomain) ||
        RESERVED_SUBDOMAINS.has(requestedSubdomain)
      ) {
        return fail(res, "Choose a valid available subdomain using letters, numbers and hyphens.");
      }

      const existingSchool = await School.findOne({
        _id: { $ne: req.school._id },
        $or: [{ subdomain: requestedSubdomain }, { slug: requestedSubdomain }]
      }).select("_id");

      if (existingSchool) return fail(res, "That school address is already in use. Choose another subdomain.", 409);
      req.school.subdomain = requestedSubdomain;
    }

    req.school.name = clean(name);
    req.school.email = clean(email).toLowerCase();
    req.school.phone = clean(phone);
    req.school.address = clean(address);
    req.school.state = clean(state);
    req.school.country = clean(country) || "Nigeria";

    const homepageMode = req.body.homepageMode === "portal-only"
      ? "portal-only"
      : "website";
    const welcomeTitle = clean(req.body.welcomeTitle).slice(0, 120);
    const welcomeMessage = clean(req.body.welcomeMessage).slice(0, 500);
    req.school.portalSettings = {
      ...(req.school.portalSettings?.toObject?.() || req.school.portalSettings || {}),
      homepageMode,
      welcomeTitle,
      welcomeMessage
    };

    // The logo is managed through the authenticated image upload endpoint.
    const days = Array.isArray(schoolDays) ? schoolDays : schoolDays ? [schoolDays] : [];
    const allowedDays = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
    req.school.timetableSettings = req.school.timetableSettings || {};
    req.school.timetableSettings.schoolDays = [...new Set(days.map(clean).filter(day => allowedDays.includes(day)))];
    await req.school.save();
    return res.redirect("/admin/operations?notice=" + encodeURIComponent("School settings saved."));
  } catch (error) { console.error("SCHOOL SETTINGS SAVE:", error); return fail(res, "Unable to save school settings: " + error.message); }
});

router.post("/operations/sessions", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    const name = clean(req.body.name), startDate = dateValue(req.body.startDate), endDate = dateValue(req.body.endDate);
    if (!name || !startDate || !endDate || Number.isNaN(+startDate) || Number.isNaN(+endDate) || endDate <= startDate) return fail(res, "Enter a session name and valid start/end dates.");
    const overlap = await AcademicSession.findOne({ school: req.user.school, startDate: { $lte: endDate }, endDate: { $gte: startDate } });
    if (overlap) return fail(res, "These dates overlap the existing session " + overlap.name + ".");
    await AcademicSession.create({ school: req.user.school, name, startDate, endDate, createdBy: req.user._id });
    return res.redirect("/admin/operations?notice=" + encodeURIComponent("Academic session created."));
  } catch (error) { console.error("SESSION CREATE:", error); return fail(res, error.code === 11000 ? "That academic session already exists." : "Unable to create session: " + error.message); }
});

router.post("/operations/sessions/:id/activate", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    if (!validId(req.params.id)) return fail(res, "Invalid session.", 400);
    const session = await AcademicSession.findOne({ _id: req.params.id, school: req.user.school });
    if (!session) return fail(res, "Session not found.", 404);
    if (session.status === "completed") return fail(res, "A completed session cannot be reactivated. Create a new session instead.");
    const otherActiveSession = await AcademicSession.findOne({
      school: req.user.school,
      status: "active",
      _id: { $ne: session._id },
    }).select("name");
    if (otherActiveSession) {
      return fail(res, "Close " + otherActiveSession.name + " through Senate before activating another academic session.", 409);
    }
    session.status = "active";
    session.activatedAt = new Date();
    await session.save();
    req.school.academicSession = { name: session.name, startDate: session.startDate, endDate: session.endDate };
    await req.school.save();
    return res.redirect("/admin/operations?notice=" + encodeURIComponent(session.name + " is now the active session. Existing historical records were not changed."));
  } catch (error) { console.error("SESSION ACTIVATE:", error); return fail(res, "Unable to activate session: " + error.message); }
});

router.post("/operations/terms", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    const { sessionId, name } = req.body;
    const session = validId(sessionId) ? await AcademicSession.findOne({ _id: sessionId, school: req.user.school }) : null;
    if (session?.status === "completed") return fail(res, "You cannot add a term to a session that Senate has closed.", 409);
    const startDate = dateValue(req.body.startDate), endDate = dateValue(req.body.endDate), resumptionDate = dateValue(req.body.resumptionDate);
    if (!session || !["First Term", "Second Term", "Third Term"].includes(name) || !startDate || !endDate || Number.isNaN(+startDate) || Number.isNaN(+endDate) || (resumptionDate && Number.isNaN(+resumptionDate)) || endDate <= startDate) return fail(res, "Choose a valid session and term with valid dates.");
    if (startDate < session.startDate || endDate > session.endDate) return fail(res, "Term dates must fall inside the selected academic session.");
    const overlap = await AcademicTerm.findOne({ school: req.user.school, session: session._id, startDate: { $lte: endDate }, endDate: { $gte: startDate } });
    if (overlap) return fail(res, "Term dates overlap " + overlap.name + ".");
    await AcademicTerm.create({ school: req.user.school, session: session._id, name, startDate, endDate, resumptionDate, createdBy: req.user._id });
    return res.redirect("/admin/operations?notice=" + encodeURIComponent(name + " added."));
  } catch (error) { console.error("TERM CREATE:", error); return fail(res, error.code === 11000 ? "That term already exists in this session." : "Unable to create term: " + error.message); }
});

router.post("/operations/terms/:id/activate", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    if (!validId(req.params.id)) return fail(res, "Invalid term.", 400);
    const term = await AcademicTerm.findOne({ _id: req.params.id, school: req.user.school }).populate("session", "status");
    if (!term) return fail(res, "Term not found.", 404);
    if (!term.session || term.session.status !== "active") return fail(res, "Only a term in the active academic session can be activated.");
    if (term.status === "completed") return fail(res, "A completed term cannot be reactivated.");
    await AcademicTerm.updateMany({ school: req.user.school, session: term.session._id, status: "active", _id: { $ne: term._id } }, { $set: { status: "completed" } });
    term.status = "active";
    await term.save();
    return res.redirect("/admin/operations?notice=" + encodeURIComponent(term.name + " is now the active term."));
  } catch (error) { console.error("TERM ACTIVATE:", error); return fail(res, "Unable to activate term: " + error.message); }
});

router.post("/operations/promotions", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  let promotion;
  try {
    const { studentId, classId, fromSession, toSession, note } = req.body;
    if (!validId(studentId) || !validId(classId) || !clean(fromSession) || !clean(toSession) || fromSession === toSession) return fail(res, "Choose a student, destination class and two different sessions.");
    const [student, targetClass, targetSession] = await Promise.all([
      Student.findOne({ _id: studentId, school: req.user.school, status: "active" }),
      ClassModel.findOne({ _id: classId, school: req.user.school, status: "active" }),
      AcademicSession.findOne({ school: req.user.school, name: toSession })
    ]);
    if (!student || !targetClass) return fail(res, "Student or destination class was not found in this school.", 404);
    if (!targetSession || !["planned", "active"].includes(targetSession.status)) return fail(res, "Create the destination academic session before promoting students.");
    if (targetClass.academicSession !== toSession) return fail(res, "The destination class must belong to the selected new session.");
    const oldClass = student.class ? await ClassModel.findOne({ _id: student.class, school: req.user.school }) : null;
    const actualFromSession = student.academicSession || oldClass?.academicSession || "";
    if (actualFromSession && actualFromSession !== fromSession) return fail(res, "The student's current session does not match the promotion's source session.");
    const classSize = await Student.countDocuments({ school: req.user.school, class: targetClass._id, status: "active" });
    if (classSize >= targetClass.capacity) return fail(res, "The destination class has reached its student capacity.");
    promotion = await StudentPromotion.create({
      school: req.user.school, student: student._id, fromClass: oldClass?._id || null, toClass: targetClass._id,
      fromClassName: oldClass ? (oldClass.section ? oldClass.name + " " + oldClass.section : oldClass.name) : student.className || "",
      toClassName: targetClass.section ? targetClass.name + " " + targetClass.section : targetClass.name,
      fromSession, toSession, previousStatus: student.status, promotedBy: req.user._id, note: clean(note)
    });
    student.class = targetClass._id;
    student.className = promotion.toClassName;
    student.section = targetClass.section || "";
    student.academicSession = toSession;
    await student.save();
    return res.redirect("/admin/operations?notice=" + encodeURIComponent(student.firstName + " " + student.lastName + " promoted. Prior attendance, results and invoices remain in their original session."));
  } catch (error) {
    if (promotion?._id) await StudentPromotion.deleteOne({ _id: promotion._id, school: req.user.school }).catch(() => {});
    console.error("STUDENT PROMOTION:", error);
    return fail(res, error.code === 11000 ? "This student has already been promoted from that session to the selected session." : "Unable to promote student: " + error.message);
  }
});

router.post("/operations/hostels", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    const { name, code, gender, description, wardenName, wardenPhone } = req.body;
    if (!clean(name) || !clean(code) || !["male", "female", "mixed"].includes(gender)) return fail(res, "Hostel name, code and a valid accommodation type are required.");
    await Hostel.create({ school: req.user.school, name: clean(name), code: clean(code).toUpperCase(), gender, description: clean(description), wardenName: clean(wardenName), wardenPhone: clean(wardenPhone), createdBy: req.user._id });
    return res.redirect("/admin/operations?notice=" + encodeURIComponent("Hostel created."));
  } catch (error) { console.error("HOSTEL CREATE:", error); return fail(res, error.code === 11000 ? "A hostel with that code already exists." : "Unable to create hostel: " + error.message); }
});

router.post("/operations/hostels/rooms", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    const hostel = validId(req.body.hostelId) ? await Hostel.findOne({ _id: req.body.hostelId, school: req.user.school, status: "active" }) : null;
    const capacity = Number(req.body.capacity);
    if (!hostel || !clean(req.body.name) || !Number.isInteger(capacity) || capacity < 1 || capacity > 100) return fail(res, "Choose an active hostel and enter a room name and capacity from 1 to 100.");
    await HostelRoom.create({ school: req.user.school, hostel: hostel._id, name: clean(req.body.name), capacity, floor: clean(req.body.floor) });
    return res.redirect("/admin/operations?notice=" + encodeURIComponent("Hostel room created."));
  } catch (error) { console.error("HOSTEL ROOM CREATE:", error); return fail(res, error.code === 11000 ? "That room already exists in this hostel." : "Unable to create room: " + error.message); }
});

router.post("/operations/hostels/allocate", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    const { studentId, hostelId, roomId, bedNumber, academicSession } = req.body;
    const [student, hostel, room] = await Promise.all([
      validId(studentId) ? Student.findOne({ _id: studentId, school: req.user.school, status: "active" }) : null,
      validId(hostelId) ? Hostel.findOne({ _id: hostelId, school: req.user.school, status: "active" }) : null,
      validId(roomId) ? HostelRoom.findOne({ _id: roomId, school: req.user.school, status: "active" }) : null
    ]);
    if (!student || !hostel || !room || room.hostel.toString() !== hostel._id.toString() || !clean(bedNumber) || !clean(academicSession)) return fail(res, "Select a valid student, hostel, room, bed and academic session.");
    const allocationSession = await AcademicSession.findOne({ school: req.user.school, name: clean(academicSession) });
    if (!allocationSession && req.school.academicSession?.name !== clean(academicSession)) return fail(res, "Choose an academic session configured for this school.");
    if (hostel.gender !== "mixed" && student.gender !== hostel.gender) return fail(res, "This hostel is not configured for the student's gender.");
    if (await HostelAllocation.exists({ school: req.user.school, student: student._id, status: "active" })) return fail(res, "This student already has an active hostel allocation.");
    const occupied = await HostelAllocation.countDocuments({ school: req.user.school, room: room._id, status: "active" });
    if (occupied >= room.capacity) return fail(res, "This room is at full capacity.");
    if (await HostelAllocation.exists({ school: req.user.school, room: room._id, bedNumber: clean(bedNumber).toUpperCase(), status: "active" })) return fail(res, "That bed is already assigned.");
    await HostelAllocation.create({ school: req.user.school, student: student._id, hostel: hostel._id, room: room._id, bedNumber: clean(bedNumber).toUpperCase(), academicSession: clean(academicSession), checkInDate: dateValue(req.body.checkInDate) || new Date(), expectedCheckoutDate: dateValue(req.body.expectedCheckoutDate), notes: clean(req.body.notes), allocatedBy: req.user._id });
    return res.redirect("/admin/operations?notice=" + encodeURIComponent("Student assigned to hostel."));
  } catch (error) { console.error("HOSTEL ALLOCATION:", error); return fail(res, error.code === 11000 ? "That bed is already allocated." : "Unable to allocate student: " + error.message); }
});

router.post("/operations/hostels/allocations/:id/checkout", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    const allocation = await HostelAllocation.findOne({ _id: req.params.id, school: req.user.school, status: "active" });
    if (!allocation) return fail(res, "Active hostel allocation not found.", 404);
    allocation.status = "checked_out";
    allocation.actualCheckoutDate = dateValue(req.body.checkoutDate) || new Date();
    allocation.checkedOutBy = req.user._id;
    await allocation.save();
    return res.redirect("/admin/operations?notice=" + encodeURIComponent("Student checked out. The bed is now available."));
  } catch (error) { console.error("HOSTEL CHECKOUT:", error); return fail(res, "Unable to check out student: " + error.message); }
});


/* =========================================================
   SCHOOL TRANSPORT MANAGEMENT
========================================================= */
router.get("/transport", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    const [buses, routes, students, allocations, sessions] = await Promise.all([
      TransportBus.find({ school: req.user.school }).sort({ name: 1 }).lean(),
      TransportRoute.find({ school: req.user.school }).populate("bus", "name registrationNumber capacity driverName driverPhone").sort({ name: 1 }).lean(),
      Student.find({ school: req.user.school, status: "active" }).select("firstName lastName admissionNumber gender academicSession").sort({ lastName: 1, firstName: 1 }).lean(),
      TransportAllocation.find({ school: req.user.school, status: "active" }).populate("student", "firstName lastName admissionNumber").populate("route", "name code").populate("bus", "name registrationNumber").sort({ createdAt: -1 }).lean(),
      AcademicSession.find({ school: req.user.school, status: { $in: ["planned", "active"] } }).sort({ startDate: -1 }).lean()
    ]);
    const occupancy = {};
    for (const item of allocations) occupancy[String(item.route?._id || item.route)] = (occupancy[String(item.route?._id || item.route)] || 0) + 1;
    return res.render("admin/transport/index", {
      title: "Transport Management — Eduvera", user: req.user, school: req.school,
      buses, routes, students, allocations, sessions, occupancy,
      currentSession: req.school.academicSession?.name || "",
      notice: clean(req.query.notice)
    });
  } catch (error) {
    console.error("TRANSPORT PAGE:", error);
    return fail(res, "Unable to load transport management.", 500);
  }
});

router.post("/transport/buses", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    const { name, registrationNumber, capacity, driverName, driverPhone, attendantName, notes } = req.body;
    const seats = Number(capacity);
    if (!clean(name) || !clean(registrationNumber) || !Number.isInteger(seats) || seats < 1 || seats > 100) return fail(res, "Enter a bus name, registration number and seat capacity from 1 to 100.");
    await TransportBus.create({
      school: req.user.school, name: clean(name), registrationNumber: clean(registrationNumber).toUpperCase(),
      capacity: seats, driverName: clean(driverName), driverPhone: clean(driverPhone),
      attendantName: clean(attendantName), notes: clean(notes), createdBy: req.user._id
    });
    return res.redirect("/admin/transport?notice=" + encodeURIComponent("School bus registered."));
  } catch (error) {
    console.error("TRANSPORT BUS CREATE:", error);
    return fail(res, error.code === 11000 ? "A bus with that registration number already exists." : "Unable to register bus: " + error.message);
  }
});

router.post("/transport/routes", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    const { name, code, busId, direction, academicSession, feePerSession, stops } = req.body;
    const bus = validId(busId) ? await TransportBus.findOne({ _id: busId, school: req.user.school, status: "active" }) : null;
    const session = await AcademicSession.findOne({ school: req.user.school, name: clean(academicSession), status: { $in: ["planned", "active"] } });
    const fee = Number(feePerSession || 0);
    const stopRows = String(stops || "").split("\n").map(line => line.trim()).filter(Boolean).map((line, index) => {
      const [stopName, pickupTime = "", dropoffTime = ""] = line.split("|").map(part => part.trim());
      return { name: stopName, pickupTime, dropoffTime, order: index + 1 };
    });
    if (!clean(name) || !clean(code) || !bus || !session || !["two_way", "morning_only", "afternoon_only"].includes(direction) || !Number.isFinite(fee) || fee < 0 || stopRows.length < 1 || stopRows.some(stop => !stop.name)) return fail(res, "Complete the route details, choose an active bus and configured session, and provide at least one valid stop.");
    await TransportRoute.create({
      school: req.user.school, name: clean(name), code: clean(code).toUpperCase(), bus: bus._id,
      direction, academicSession: session.name, feePerSession: fee, stops: stopRows, createdBy: req.user._id
    });
    return res.redirect("/admin/transport?notice=" + encodeURIComponent("Transport route created."));
  } catch (error) {
    console.error("TRANSPORT ROUTE CREATE:", error);
    return fail(res, error.code === 11000 ? "That route code already exists or this bus already operates an active route." : "Unable to create route: " + error.message);
  }
});

router.post("/transport/allocations", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    const { studentId, routeId, pickupStop, dropoffStop, notes } = req.body;
    const [student, route] = await Promise.all([
      validId(studentId) ? Student.findOne({ _id: studentId, school: req.user.school, status: "active" }) : null,
      validId(routeId) ? TransportRoute.findOne({ _id: routeId, school: req.user.school, status: "active" }).populate("bus") : null
    ]);
    if (!student || !route || !route.bus || route.bus.status !== "active") return fail(res, "Choose an active student and route with an active bus.");
    const stopNames = route.stops.map(stop => stop.name);
    if (!stopNames.includes(clean(pickupStop)) || !stopNames.includes(clean(dropoffStop))) return fail(res, "Pickup and drop-off must be valid stops on the selected route.");
    if (stopNames.indexOf(clean(pickupStop)) > stopNames.indexOf(clean(dropoffStop))) return fail(res, "The drop-off stop must be at or after the pickup stop.");
    if (await TransportAllocation.exists({ school: req.user.school, student: student._id, status: "active" })) return fail(res, "This student already has an active transport allocation.");
    const occupied = await TransportAllocation.countDocuments({ school: req.user.school, route: route._id, status: "active" });
    if (occupied >= route.bus.capacity) return fail(res, "This route has reached the bus seat capacity.");
    await TransportAllocation.create({
      school: req.user.school, student: student._id, route: route._id, bus: route.bus._id,
      pickupStop: clean(pickupStop), dropoffStop: clean(dropoffStop),
      academicSession: route.academicSession, notes: clean(notes), allocatedBy: req.user._id
    });
    return res.redirect("/admin/transport?notice=" + encodeURIComponent("Student transport seat allocated."));
  } catch (error) {
    console.error("TRANSPORT ALLOCATION:", error);
    return fail(res, error.code === 11000 ? "This student already has an active transport allocation." : "Unable to allocate transport: " + error.message);
  }
});

router.post("/transport/allocations/:id/cancel", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    if (!validId(req.params.id)) return fail(res, "Invalid transport allocation.", 400);
    const allocation = await TransportAllocation.findOne({ _id: req.params.id, school: req.user.school, status: "active" });
    if (!allocation) return fail(res, "Active transport allocation not found.", 404);
    allocation.status = "cancelled";
    allocation.cancelledBy = req.user._id;
    allocation.cancelledAt = new Date();
    await allocation.save();
    return res.redirect("/admin/transport?notice=" + encodeURIComponent("Transport allocation cancelled and seat released."));
  } catch (error) {
    console.error("TRANSPORT ALLOCATION CANCEL:", error);
    return fail(res, "Unable to cancel transport allocation: " + error.message);
  }
});

module.exports = router;
