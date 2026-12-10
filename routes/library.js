const express = require("express");
const mongoose = require("mongoose");
const School = require("../models/School");
const Student = require("../models/Student");
const LibraryBook = require("../models/LibraryBook");
const LibraryCopy = require("../models/LibraryCopy");
const LibraryLoan = require("../models/LibraryLoan");
const LibrarySetting = require("../models/LibrarySetting");
const { protect, requireRole } = require("../middleware/auth");

const router = express.Router();
const clean = (value) => String(value ?? "").trim();
const validId = (value) => mongoose.isValidObjectId(value);
const fail = (res, message, status = 400) => res.status(status).send(message);
const dayMs = 24 * 60 * 60 * 1000;

const loadSchool = async (req, res, next) => {
  try {
    if (!req.user?.school) return fail(res, "Your account is not linked to a school.", 401);
    req.school = await School.findById(req.user.school);
    if (!req.school) return fail(res, "School not found.", 404);
    next();
  } catch (error) {
    console.error("LIBRARY SCHOOL LOAD:", error);
    return fail(res, "Unable to load the school library.", 500);
  }
};

const getSettings = async (schoolId) => {
  let settings = await LibrarySetting.findOne({ school: schoolId });
  if (!settings) settings = await LibrarySetting.create({ school: schoolId });
  return settings;
};

const renderLibrary = async (req, res, notice = "") => {
  const school = req.user.school;
  const [settings, books, copies, students, activeLoans, recentLoans] = await Promise.all([
    getSettings(school),
    LibraryBook.find({ school, status: "active" }).sort({ title: 1 }).lean(),
    LibraryCopy.find({ school }).populate("book", "title author").sort({ accessionNumber: 1 }).lean(),
    Student.find({ school, status: "active" }).select("firstName lastName admissionNumber").sort({ lastName: 1, firstName: 1 }).lean(),
    LibraryLoan.find({ school, status: "borrowed" })
      .populate("student", "firstName lastName admissionNumber")
      .populate("book", "title author")
      .populate("copy", "accessionNumber")
      .sort({ dueAt: 1 }).lean(),
    LibraryLoan.find({ school, status: { $in: ["returned", "lost"] } })
      .populate("student", "firstName lastName admissionNumber")
      .populate("book", "title")
      .populate("copy", "accessionNumber")
      .sort({ updatedAt: -1 }).limit(20).lean()
  ]);
  const now = new Date();
  const loans = activeLoans.map((loan) => {
    const overdueDays = loan.dueAt < now ? Math.ceil((now - loan.dueAt) / dayMs) : 0;
    return { ...loan, overdueDays, estimatedFine: overdueDays * Number(loan.fineDailyRate || 0) };
  });
  const availableCopies = copies.filter((copy) => copy.status === "available").length;
  return res.render("admin/library/index", {
    title: "Library Management — Eduvera",
    user: req.user,
    school: req.school,
    settings,
    books,
    copies,
    students,
    loans,
    recentLoans,
    availableCopies,
    overdueCount: loans.filter((loan) => loan.overdueDays > 0).length,
    notice,
    today: now.toISOString().slice(0, 10),
    defaultDueDate: new Date(now.getTime() + Number(settings.defaultLoanDays || 14) * dayMs).toISOString().slice(0, 10)
  });
};

router.get("/library", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try { return await renderLibrary(req, res, clean(req.query.notice)); }
  catch (error) { console.error("LIBRARY PAGE:", error); return fail(res, "Unable to load library management.", 500); }
});

router.post("/library/settings", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    const maxActiveLoans = Number(req.body.maxActiveLoans);
    const defaultLoanDays = Number(req.body.defaultLoanDays);
    const dailyFineAmount = Number(req.body.dailyFineAmount);
    if (!Number.isInteger(maxActiveLoans) || maxActiveLoans < 1 || maxActiveLoans > 10 ||
        !Number.isInteger(defaultLoanDays) || defaultLoanDays < 1 || defaultLoanDays > 90 ||
        !Number.isFinite(dailyFineAmount) || dailyFineAmount < 0 || dailyFineAmount > 100000) {
      return fail(res, "Enter a borrowing limit from 1–10, loan duration from 1–90 days and a valid daily fine amount.");
    }
    await LibrarySetting.findOneAndUpdate(
      { school: req.user.school },
      { $set: { maxActiveLoans, defaultLoanDays, dailyFineAmount } },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );
    return res.redirect("/admin/library?notice=" + encodeURIComponent("Library borrowing policy saved."));
  } catch (error) { console.error("LIBRARY SETTINGS:", error); return fail(res, "Unable to save library policy."); }
});

router.post("/library/books", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    const title = clean(req.body.title), author = clean(req.body.author);
    if (!title || !author) return fail(res, "Book title and author are required.");
    await LibraryBook.create({
      school: req.user.school,
      title, author,
      isbn: clean(req.body.isbn),
      publisher: clean(req.body.publisher),
      category: clean(req.body.category) || "General",
      edition: clean(req.body.edition),
      description: clean(req.body.description),
      createdBy: req.user._id
    });
    return res.redirect("/admin/library?notice=" + encodeURIComponent("Book added to the catalogue."));
  } catch (error) {
    console.error("LIBRARY BOOK CREATE:", error);
    return fail(res, error.code === 11000 ? "A book with that ISBN already exists in this school's catalogue." : "Unable to add book.");
  }
});

router.post("/library/books/:id/copies", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    if (!validId(req.params.id)) return fail(res, "Invalid book.");
    const book = await LibraryBook.findOne({ _id: req.params.id, school: req.user.school, status: "active" });
    if (!book) return fail(res, "Book not found in this school catalogue.", 404);
    const accessionNumber = clean(req.body.accessionNumber).toUpperCase();
    if (!accessionNumber) return fail(res, "An accession number is required for every physical copy.");
    await LibraryCopy.create({
      school: req.user.school, book: book._id, accessionNumber,
      shelfLocation: clean(req.body.shelfLocation),
      condition: ["good", "fair", "damaged"].includes(req.body.condition) ? req.body.condition : "good",
      notes: clean(req.body.notes)
    });
    return res.redirect("/admin/library?notice=" + encodeURIComponent("Physical copy registered."));
  } catch (error) {
    console.error("LIBRARY COPY CREATE:", error);
    return fail(res, error.code === 11000 ? "That accession number is already in use in this school." : "Unable to register copy.");
  }
});

router.post("/library/loans", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  let reservedCopy = null;
  try {
    const { studentId, copyId } = req.body;
    const dueAt = req.body.dueAt ? new Date(req.body.dueAt + "T23:59:59.999") : null;
    if (!validId(studentId) || !validId(copyId) || !dueAt || Number.isNaN(+dueAt) || dueAt <= new Date()) {
      return fail(res, "Choose a student, an available copy and a future due date.");
    }
    const [student, settings] = await Promise.all([
      Student.findOne({ _id: studentId, school: req.user.school, status: "active" }),
      getSettings(req.user.school)
    ]);
    if (!student) return fail(res, "Active student not found in this school.", 404);
    const currentLoans = await LibraryLoan.countDocuments({ school: req.user.school, student: student._id, status: "borrowed" });
    if (currentLoans >= settings.maxActiveLoans) return fail(res, "This student has reached the school's active borrowing limit.");
    reservedCopy = await LibraryCopy.findOneAndUpdate(
      { _id: copyId, school: req.user.school, status: "available" },
      { $set: { status: "borrowed" } },
      { new: true }
    );
    if (!reservedCopy) return fail(res, "That copy is no longer available. Refresh the library list and try another copy.");
    const book = await LibraryBook.findOne({ _id: reservedCopy.book, school: req.user.school, status: "active" });
    if (!book) {
      await LibraryCopy.updateOne({ _id: reservedCopy._id, school: req.user.school, status: "borrowed" }, { $set: { status: "available" } });
      reservedCopy = null;
      return fail(res, "The catalogue record for this copy is not active.");
    }
    try {
      await LibraryLoan.create({
        school: req.user.school, student: student._id, book: book._id, copy: reservedCopy._id,
        borrowedAt: new Date(), dueAt, fineDailyRate: settings.dailyFineAmount,
        issuedBy: req.user._id, notes: clean(req.body.notes)
      });
    } catch (error) {
      await LibraryCopy.updateOne({ _id: reservedCopy._id, school: req.user.school, status: "borrowed" }, { $set: { status: "available" } });
      reservedCopy = null;
      throw error;
    }
    return res.redirect("/admin/library?notice=" + encodeURIComponent("Book issued to " + student.firstName + " " + student.lastName + "."));
  } catch (error) {
    console.error("LIBRARY ISSUE:", error);
    if (reservedCopy) await LibraryCopy.updateOne({ _id: reservedCopy._id, school: req.user.school, status: "borrowed" }, { $set: { status: "available" } }).catch(() => {});
    return fail(res, error.code === 11000 ? "This copy already has an active loan." : "Unable to issue this book.");
  }
});

router.post("/library/loans/:id/return", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    if (!validId(req.params.id)) return fail(res, "Invalid loan.");
    const loan = await LibraryLoan.findOne({ _id: req.params.id, school: req.user.school, status: "borrowed" });
    if (!loan) return fail(res, "Active loan not found.", 404);
    const returnedAt = new Date();
    const overdueDays = loan.dueAt < returnedAt ? Math.ceil((returnedAt - loan.dueAt) / dayMs) : 0;
    const fineAmount = overdueDays * Number(loan.fineDailyRate || 0);
    const copy = await LibraryCopy.findOne({ _id: loan.copy, school: req.user.school, status: "borrowed" });
    if (!copy) return fail(res, "The linked physical copy is unavailable; resolve its inventory status before closing this loan.", 409);
    loan.status = "returned";
    loan.returnedAt = returnedAt;
    loan.receivedBy = req.user._id;
    loan.fineAmount = fineAmount;
    loan.fineStatus = fineAmount > 0 ? "pending" : "none";
    await loan.save();
    copy.status = "available";
    await copy.save();
    return res.redirect("/admin/library?notice=" + encodeURIComponent(fineAmount > 0
      ? "Book returned. An overdue fine of ₦" + fineAmount.toLocaleString("en-NG") + " is pending."
      : "Book returned and copy is available again."));
  } catch (error) { console.error("LIBRARY RETURN:", error); return fail(res, "Unable to process this return."); }
});

router.post("/library/loans/:id/fine-paid", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    if (!validId(req.params.id)) return fail(res, "Invalid loan.");
    const loan = await LibraryLoan.findOneAndUpdate(
      { _id: req.params.id, school: req.user.school, status: "returned", fineStatus: "pending", fineAmount: { $gt: 0 } },
      { $set: { fineStatus: "paid", finePaidAt: new Date(), finePaidBy: req.user._id } },
      { new: true, runValidators: true }
    );
    if (!loan) return fail(res, "No pending returned-book fine was found.", 404);
    return res.redirect("/admin/library?notice=" + encodeURIComponent("Fine marked as paid. No finance invoice or payment was created."));
  } catch (error) { console.error("LIBRARY FINE PAYMENT:", error); return fail(res, "Unable to update fine status."); }
});

router.post("/library/loans/:id/fine-waive", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    if (!validId(req.params.id)) return fail(res, "Invalid loan.");
    const reason = clean(req.body.reason);
    if (reason.length < 5) return fail(res, "Enter a reason of at least five characters to waive a fine.");
    const loan = await LibraryLoan.findOneAndUpdate(
      { _id: req.params.id, school: req.user.school, status: "returned", fineStatus: "pending", fineAmount: { $gt: 0 } },
      { $set: { fineStatus: "waived", fineWaiverReason: reason, fineWaivedBy: req.user._id } },
      { new: true }
    );
    if (!loan) return fail(res, "No pending returned-book fine was found.", 404);
    return res.redirect("/admin/library?notice=" + encodeURIComponent("Fine waived with an audit reason."));
  } catch (error) { console.error("LIBRARY FINE WAIVER:", error); return fail(res, "Unable to waive this fine."); }
});

router.post("/library/loans/:id/lost", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    if (!validId(req.params.id)) return fail(res, "Invalid loan.");
    const loan = await LibraryLoan.findOne({ _id: req.params.id, school: req.user.school, status: "borrowed" });
    if (!loan) return fail(res, "Active loan not found.", 404);
    const copy = await LibraryCopy.findOne({ _id: loan.copy, school: req.user.school, status: "borrowed" });
    if (!copy) return fail(res, "Linked copy inventory record was not found.", 404);
    loan.status = "lost";
    loan.returnedAt = new Date();
    loan.receivedBy = req.user._id;
    loan.fineStatus = "none";
    await loan.save();
    copy.status = "lost";
    await copy.save();
    return res.redirect("/admin/library?notice=" + encodeURIComponent("Loan closed as lost and the copy was removed from available stock. No automatic replacement charge was created."));
  } catch (error) { console.error("LIBRARY LOST COPY:", error); return fail(res, "Unable to close this lost-book loan."); }
});

module.exports = router;
