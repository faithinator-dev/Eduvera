const express = require("express");
const mongoose = require("mongoose");

const School = require("../models/School");
const Student = require("../models/Student");
const ClassModel = require("../models/Class");
const FeeStructure = require("../models/FeeStructure");
const FeeInvoice = require("../models/FeeInvoice");
const FeePayment = require("../models/FeePayment");

const { protect, requireRole } = require("../middleware/auth");

const router = express.Router();

const TERMS = ["First Term", "Second Term", "Third Term"];
const PAYMENT_METHODS = [
  { value: "cash", label: "Cash" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "pos", label: "POS" },
  { value: "cheque", label: "Cheque" },
  { value: "other", label: "Other" },
];
const clean = (value) => String(value ?? "").trim();
const isId = (value) => mongoose.isValidObjectId(value);
const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

const toMoney = (value) => {
  if (value === "" || value === null || value === undefined) return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return null;
  return roundMoney(number);
};

const isDateKey = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return false;
  const date = new Date(String(value) + "T00:00:00.000Z");
  return !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === String(value);
};

const toUtcDate = (value) => new Date(value + "T00:00:00.000Z");

const lagosDateKey = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

const todayStart = () => toUtcDate(lagosDateKey());

const dateKey = (date) =>
  date ? new Date(date).toISOString().slice(0, 10) : "";

const classLabel = (item) =>
  item ? item.name + (item.section ? " " + item.section : "") : "Class unavailable";

const formatMoney = (value) =>
  Number(value || 0).toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const invoiceStatus = (invoice) => {
  if (invoice.status === "cancelled") return "cancelled";
  if (Number(invoice.balance) <= 0.005) return "paid";
  if (invoice.dueDate && new Date(invoice.dueDate) < todayStart()) return "overdue";
  if (Number(invoice.amountPaid) > 0) return "partially_paid";
  return "issued";
};

const makeNumber = (prefix) => {
  const id = new mongoose.Types.ObjectId().toString().slice(-8).toUpperCase();
  return prefix + "-" + new Date().getFullYear() + "-" + id;
};

const routeError = (message, statusCode = 400) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const loadSchool = async (req, res, next) => {
  try {
    if (!req.user?.school) {
      return res.status(401).send("School information is missing.");
    }

    const school = await School.findById(req.user.school);
    if (!school) return res.status(404).send("School not found.");

    req.school = school;
    return next();
  } catch (error) {
    console.error("FINANCE LOAD SCHOOL ERROR:", error);
    return res.status(500).send("Unable to load your school information.");
  }
};

const normalizeFeeItems = (submitted) => {
  const rows = Array.isArray(submitted)
    ? submitted
    : submitted && typeof submitted === "object"
      ? Object.values(submitted)
      : [];

  return rows
    .map((row) => ({
      name: clean(row?.name).slice(0, 100),
      description: clean(row?.description).slice(0, 250),
      amount: toMoney(row?.amount),
    }))
    .filter((row) => row.name || row.amount !== null);
};

const renderFeeForm = async (req, res, options = {}) => {
  const classes = await ClassModel.find({
    school: req.user.school,
    status: "active",
  })
    .select("name section code academicSession")
    .sort({ academicSession: -1, name: 1, section: 1 })
    .lean();

  return res.status(options.status || 200).render("admin/finance/fee-form", {
    title: "Create Fee Structure — Eduvera",
    user: req.user,
    school: req.school,
    classes,
    formData: options.formData || {},
    error: options.error || null,
  });
};

const getInvoice = async (schoolId, invoiceId) => {
  if (!isId(invoiceId)) return null;
  return FeeInvoice.findOne({ _id: invoiceId, school: schoolId })
    .populate("student", "firstName middleName lastName admissionNumber parentName parentPhone")
    .populate("class", "name section code")
    .populate("feeStructure", "name")
    .populate("issuedBy", "firstName lastName")
    .populate("adjustmentHistory.changedBy", "firstName lastName")
    .lean();
};

/* =========================================================
   FINANCE OVERVIEW
========================================================= */

router.get(
  "/admin/finance",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const schoolId = req.user.school;
      const today = todayStart();

      const [summaryRows, feeCount, invoiceCount, recentInvoices, recentPayments] =
        await Promise.all([
          FeeInvoice.aggregate([
            { $match: { school: new mongoose.Types.ObjectId(schoolId), status: { $ne: "cancelled" } } },
            {
              $group: {
                _id: null,
                billed: { $sum: "$netAmount" },
                collected: { $sum: "$amountPaid" },
                outstanding: { $sum: "$balance" },
                overdue: {
                  $sum: {
                    $cond: [
                      { $and: [{ $gt: ["$balance", 0] }, { $lt: ["$dueDate", today] }] },
                      "$balance",
                      0,
                    ],
                  },
                },
              },
            },
          ]),
          FeeStructure.countDocuments({ school: schoolId, status: { $ne: "archived" } }),
          FeeInvoice.countDocuments({ school: schoolId, status: { $ne: "cancelled" } }),
          FeeInvoice.find({ school: schoolId, status: { $ne: "cancelled" } })
            .sort({ createdAt: -1 })
            .limit(8)
            .populate("student", "firstName middleName lastName admissionNumber")
            .lean(),
          FeePayment.find({ school: schoolId })
            .sort({ paymentDate: -1, createdAt: -1 })
            .limit(6)
            .populate("student", "firstName middleName lastName admissionNumber")
            .populate("receivedBy", "firstName lastName")
            .lean(),
        ]);

      const summary = summaryRows[0] || {
        billed: 0,
        collected: 0,
        outstanding: 0,
        overdue: 0,
      };

      recentInvoices.forEach((invoice) => {
        invoice.displayStatus = invoiceStatus(invoice);
      });

      return res.render("admin/finance/index", {
        title: "Fees & Finance — Eduvera",
        user: req.user,
        school: req.school,
        summary,
        feeCount,
        invoiceCount,
        recentInvoices,
        recentPayments,
        formatMoney,
      });
    } catch (error) {
      console.error("FINANCE OVERVIEW ERROR:", error);
      return res.status(500).send("Unable to load the finance overview.");
    }
  },
);

/* =========================================================
   FEE STRUCTURES
========================================================= */

router.get(
  "/admin/finance/fees",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const structures = await FeeStructure.find({ school: req.user.school })
        .populate("class", "name section code")
        .sort({ createdAt: -1 })
        .lean();

      const counts = await FeeInvoice.aggregate([
        { $match: { school: new mongoose.Types.ObjectId(req.user.school) } },
        { $group: { _id: "$feeStructure", count: { $sum: 1 } } },
      ]);
      const countMap = new Map(counts.map((item) => [item._id.toString(), item.count]));

      structures.forEach((item) => {
        item.invoiceCount = countMap.get(item._id.toString()) || 0;
      });

      return res.render("admin/finance/fees", {
        title: "Fee Structures — Eduvera",
        user: req.user,
        school: req.school,
        structures,
        formatMoney,
      });
    } catch (error) {
      console.error("FEE STRUCTURES ERROR:", error);
      return res.status(500).send("Unable to load fee structures.");
    }
  },
);

router.get(
  "/admin/finance/fees/new",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => renderFeeForm(req, res, {
    formData: { term: "First Term", items: [{ name: "Tuition", amount: "" }] },
  }),
);

router.post(
  "/admin/finance/fees",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const classId = clean(req.body.classId);
      const name = clean(req.body.name).slice(0, 100);
      const term = clean(req.body.term);
      const dueDateKey = clean(req.body.dueDate);
      const description = clean(req.body.description).slice(0, 500);
      const items = normalizeFeeItems(req.body.items);

      if (!isId(classId) || !name || !TERMS.includes(term) ||
          !isDateKey(dueDateKey) || items.length === 0 || items.length > 30 ||
          items.some((item) => !item.name || item.amount === null || item.amount <= 0)) {
        return renderFeeForm(req, res, {
          status: 400,
          formData: req.body,
          error: "Choose a class, enter a name and due date, and add between 1 and 30 fee items with valid positive amounts.",
        });
      }

      const classDoc = await ClassModel.findOne({
        _id: classId,
        school: req.user.school,
        status: "active",
      });
      if (!classDoc) {
        return renderFeeForm(req, res, {
          status: 404,
          formData: req.body,
          error: "The selected class is unavailable. Choose an active class in your school.",
        });
      }

      const totalAmount = roundMoney(items.reduce((sum, item) => sum + item.amount, 0));
      if (totalAmount <= 0 || totalAmount > 1000000000) {
        return renderFeeForm(req, res, {
          status: 400,
          formData: req.body,
          error: "The total fee amount is outside the supported range.",
        });
      }

      const structure = await FeeStructure.create({
        school: req.user.school,
        name,
        description,
        class: classDoc._id,
        className: classLabel(classDoc),
        academicSession: classDoc.academicSession,
        term,
        dueDate: toUtcDate(dueDateKey),
        items,
        totalAmount,
        currency: "NGN",
        status: "draft",
        createdBy: req.user._id,
      });

      return res.redirect("/admin/finance/fees/" + structure._id + "?created=1");
    } catch (error) {
      if (error.code === 11000) {
        return renderFeeForm(req, res, {
          status: 409,
          formData: req.body,
          error: "A fee structure with this name already exists for the selected class, session and term.",
        });
      }
      console.error("CREATE FEE STRUCTURE ERROR:", error);
      return res.status(500).send("Unable to create the fee structure.");
    }
  },
);

router.get(
  "/admin/finance/fees/:id",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      if (!isId(req.params.id)) return res.status(404).send("Fee structure not found.");

      const structure = await FeeStructure.findOne({
        _id: req.params.id,
        school: req.user.school,
      })
        .populate("class", "name section code")
        .populate("createdBy", "firstName lastName")
        .lean();

      if (!structure) return res.status(404).send("Fee structure not found.");

      const [invoiceCount, invoiceRows] = await Promise.all([
        FeeInvoice.countDocuments({ school: req.user.school, feeStructure: structure._id }),
        FeeInvoice.aggregate([
          { $match: { school: new mongoose.Types.ObjectId(req.user.school), feeStructure: structure._id, status: { $ne: "cancelled" } } },
          {
            $group: {
              _id: null,
              billed: { $sum: "$netAmount" },
              collected: { $sum: "$amountPaid" },
              outstanding: { $sum: "$balance" },
            },
          },
        ]),
      ]);

      return res.render("admin/finance/fee-view", {
        title: structure.name + " — Fee Structure",
        user: req.user,
        school: req.school,
        structure,
        invoiceCount,
        invoiceStats: invoiceRows[0] || { billed: 0, collected: 0, outstanding: 0 },
        created: req.query.created === "1",
        updated: req.query.updated === "1",
        generated: Number(req.query.generated || 0),
        generationAttempted: Object.prototype.hasOwnProperty.call(req.query, "generated"),
        formatMoney,
      });
    } catch (error) {
      console.error("FEE STRUCTURE VIEW ERROR:", error);
      return res.status(500).send("Unable to load this fee structure.");
    }
  },
);

router.post(
  "/admin/finance/fees/:id/status",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      if (!isId(req.params.id)) return res.status(404).send("Fee structure not found.");

      const structure = await FeeStructure.findOne({
        _id: req.params.id,
        school: req.user.school,
      });
      if (!structure) return res.status(404).send("Fee structure not found.");

      const action = clean(req.body.action);
      if (action === "activate" && structure.status === "draft") {
        structure.status = "active";
        structure.activatedAt = new Date();
      } else if (action === "archive" && structure.status !== "archived") {
        structure.status = "archived";
        structure.archivedAt = new Date();
      } else {
        return res.status(409).send("This fee structure cannot make that status change.");
      }

      await structure.save();
      return res.redirect("/admin/finance/fees/" + structure._id + "?updated=1");
    } catch (error) {
      console.error("FEE STRUCTURE STATUS ERROR:", error);
      return res.status(500).send("Unable to update this fee structure.");
    }
  },
);

router.post(
  "/admin/finance/fees/:id/generate",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      if (!isId(req.params.id)) return res.status(404).send("Fee structure not found.");

      const structure = await FeeStructure.findOne({
        _id: req.params.id,
        school: req.user.school,
      });
      if (!structure) return res.status(404).send("Fee structure not found.");
      if (structure.status !== "active") {
        return res.status(409).send("Activate this fee structure before generating invoices.");
      }

      const activeClass = await ClassModel.exists({
        _id: structure.class,
        school: req.user.school,
        status: "active",
      });
      if (!activeClass) {
        return res.status(409).send("The fee structure's class is inactive. Reactivate the class before generating invoices.");
      }

      const students = await Student.find({
        school: req.user.school,
        class: structure.class,
        status: "active",
      })
        .select("firstName middleName lastName admissionNumber")
        .sort({ firstName: 1, lastName: 1 })
        .lean();

      if (!students.length) {
        return res.status(409).send("There are no active students in the selected class.");
      }

      const existing = await FeeInvoice.find({
        school: req.user.school,
        feeStructure: structure._id,
      }).select("student").lean();
      const existingStudents = new Set(existing.map((item) => item.student.toString()));
      const studentsToBill = students.filter(
        (student) => !existingStudents.has(student._id.toString()),
      );

      if (!studentsToBill.length) {
        return res.redirect("/admin/finance/fees/" + structure._id + "?generated=0");
      }

      const invoices = studentsToBill.map((student) => {
        const invoiceId = new mongoose.Types.ObjectId();
        const grossAmount = roundMoney(structure.totalAmount);
        return {
          _id: invoiceId,
          school: req.user.school,
          feeStructure: structure._id,
          invoiceNumber: makeNumber("EDU-INV"),
          student: student._id,
          class: structure.class,
          className: structure.className,
          studentName: [student.firstName, student.middleName, student.lastName].filter(Boolean).join(" "),
          admissionNumber: student.admissionNumber,
          feeName: structure.name,
          academicSession: structure.academicSession,
          term: structure.term,
          dueDate: structure.dueDate,
          currency: structure.currency,
          items: structure.items.map((item) => ({
            sourceItemId: item._id,
            name: item.name,
            description: item.description,
            amount: item.amount,
          })),
          grossAmount,
          discountAmount: 0,
          discountReason: "",
          netAmount: grossAmount,
          amountPaid: 0,
          balance: grossAmount,
          status: "issued",
          issuedBy: req.user._id,
          issuedAt: new Date(),
        };
      });

      const inserted = await FeeInvoice.insertMany(invoices, { ordered: false });
      return res.redirect("/admin/finance/fees/" + structure._id + "?generated=" + inserted.length);
    } catch (error) {
      if (error.code === 11000) {
        return res.redirect("/admin/finance/fees/" + req.params.id + "?generated=0");
      }
      console.error("GENERATE FEE INVOICES ERROR:", error);
      return res.status(500).send("Unable to generate invoices for this fee structure.");
    }
  },
);

/* =========================================================
   INVOICE REGISTER AND DETAILS
========================================================= */

router.get(
  "/admin/finance/invoices",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const selectedSession = clean(req.query.session);
      const selectedTerm = clean(req.query.term);
      const selectedStatus = clean(req.query.status);
      const selectedClass = clean(req.query.classId);
      const search = clean(req.query.q).slice(0, 80);
      const page = Math.max(1, Math.min(10000, Number.parseInt(req.query.page, 10) || 1));
      const limit = 50;
      const filter = { school: req.user.school };

      if (selectedSession) filter.academicSession = selectedSession;
      if (TERMS.includes(selectedTerm)) filter.term = selectedTerm;
      if (isId(selectedClass)) filter.class = selectedClass;

      if (search) {
        const matchingStudents = await Student.find({
          school: req.user.school,
          $or: [
            { firstName: { $regex: search, $options: "i" } },
            { middleName: { $regex: search, $options: "i" } },
            { lastName: { $regex: search, $options: "i" } },
            { admissionNumber: { $regex: search, $options: "i" } },
          ],
        }).select("_id").limit(100).lean();

        filter.$or = [
          { invoiceNumber: { $regex: search, $options: "i" } },
          { student: { $in: matchingStudents.map((student) => student._id) } },
          { admissionNumber: { $regex: search, $options: "i" } },
        ];
      }

      const today = todayStart();
      if (selectedStatus === "overdue") {
        filter.status = { $ne: "cancelled" };
        filter.balance = { $gt: 0 };
        filter.dueDate = { $lt: today };
      } else if (selectedStatus === "paid") {
        filter.status = "paid";
      } else if (selectedStatus === "partially_paid") {
        filter.status = "partially_paid";
        filter.dueDate = { $gte: today };
      } else if (selectedStatus === "issued") {
        filter.status = "issued";
        filter.dueDate = { $gte: today };
      } else if (selectedStatus === "cancelled") {
        filter.status = "cancelled";
      } else {
        filter.status = { $ne: "cancelled" };
      }

      const [invoices, total, classes] = await Promise.all([
        FeeInvoice.find(filter)
          .sort({ dueDate: 1, createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .populate("student", "firstName middleName lastName admissionNumber")
          .lean(),
        FeeInvoice.countDocuments(filter),
        ClassModel.find({ school: req.user.school })
          .select("name section")
          .sort({ name: 1, section: 1 })
          .lean(),
      ]);

      invoices.forEach((invoice) => {
        invoice.displayStatus = invoiceStatus(invoice);
      });

      const sessions = await FeeInvoice.distinct("academicSession", {
        school: req.user.school,
      });

      return res.render("admin/finance/invoices", {
        title: "Fee Invoices — Eduvera",
        user: req.user,
        school: req.school,
        invoices,
        classes,
        sessions: sessions.sort().reverse(),
        selectedSession,
        selectedTerm,
        selectedStatus,
        selectedClass,
        search,
        page,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        total,
        formatMoney,
      });
    } catch (error) {
      console.error("INVOICE REGISTER ERROR:", error);
      return res.status(500).send("Unable to load fee invoices.");
    }
  },
);

router.get(
  "/admin/finance/invoices/:id",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const invoice = await getInvoice(req.user.school, req.params.id);
      if (!invoice) return res.status(404).send("Invoice not found.");

      const payments = await FeePayment.find({
        school: req.user.school,
        invoice: invoice._id,
      })
        .populate("receivedBy", "firstName lastName")
        .sort({ paymentDate: -1, createdAt: -1 })
        .lean();

      return res.render("admin/finance/invoice-view", {
        title: invoice.invoiceNumber + " — Invoice",
        user: req.user,
        school: req.school,
        invoice,
        payments,
        displayStatus: invoiceStatus(invoice),
        created: req.query.payment === "1",
        adjusted: req.query.adjusted === "1",
        formatMoney,
        dateKey,
        todayDate: lagosDateKey(),
      });
    } catch (error) {
      console.error("INVOICE VIEW ERROR:", error);
      return res.status(500).send("Unable to load this invoice.");
    }
  },
);

router.post(
  "/admin/finance/invoices/:id/adjustment",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      if (!isId(req.params.id)) return res.status(404).send("Invoice not found.");

      const invoice = await FeeInvoice.findOne({
        _id: req.params.id,
        school: req.user.school,
      });
      if (!invoice) return res.status(404).send("Invoice not found.");
      if (invoice.status === "cancelled") {
        return res.status(409).send("A cancelled invoice cannot be adjusted.");
      }

      const nextDiscount = toMoney(req.body.discountAmount);
      const reason = clean(req.body.reason).slice(0, 500);

      if (nextDiscount === null || nextDiscount > invoice.grossAmount ||
          roundMoney(invoice.grossAmount - nextDiscount) < invoice.amountPaid ||
          !reason) {
        return res.status(400).send(
          "Enter a valid discount amount, include a reason, and ensure the revised invoice total is not below payments already received.",
        );
      }

      if (nextDiscount !== invoice.discountAmount) {
        invoice.adjustmentHistory.push({
          previousDiscount: invoice.discountAmount,
          newDiscount: nextDiscount,
          reason,
          changedBy: req.user._id,
          changedAt: new Date(),
        });
        invoice.discountAmount = nextDiscount;
        invoice.discountReason = reason;
        invoice.netAmount = roundMoney(invoice.grossAmount - nextDiscount);
        invoice.balance = roundMoney(invoice.netAmount - invoice.amountPaid);
        invoice.status = invoice.balance <= 0.005
          ? "paid"
          : invoice.amountPaid > 0
            ? "partially_paid"
            : "issued";
        await invoice.save();
      }

      return res.redirect("/admin/finance/invoices/" + invoice._id + "?adjusted=1");
    } catch (error) {
      console.error("INVOICE ADJUSTMENT ERROR:", error);
      return res.status(500).send("Unable to update this invoice's concession.");
    }
  },
);

router.post(
  "/admin/finance/invoices/:id/cancel",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      if (!isId(req.params.id)) return res.status(404).send("Invoice not found.");

      const invoice = await FeeInvoice.findOne({
        _id: req.params.id,
        school: req.user.school,
      });
      if (!invoice) return res.status(404).send("Invoice not found.");
      if (invoice.status === "cancelled") {
        return res.redirect("/admin/finance/invoices/" + invoice._id);
      }
      if (invoice.amountPaid > 0) {
        return res.status(409).send("An invoice with recorded payments cannot be cancelled. Record an authorised adjustment instead.");
      }

      const reason = clean(req.body.reason).slice(0, 500);
      if (!reason) return res.status(400).send("A cancellation reason is required.");

      invoice.status = "cancelled";
      invoice.cancelledAt = new Date();
      invoice.cancelledBy = req.user._id;
      invoice.cancellationReason = reason;
      await invoice.save();

      return res.redirect("/admin/finance/invoices/" + invoice._id + "?cancelled=1");
    } catch (error) {
      console.error("CANCEL INVOICE ERROR:", error);
      return res.status(500).send("Unable to cancel this invoice.");
    }
  },
);

/* =========================================================
   PAYMENT RECORDING AND PRINTABLE RECEIPTS
========================================================= */

router.post(
  "/admin/finance/invoices/:id/payments",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    const amount = toMoney(req.body.amount);
    const method = clean(req.body.method);
    const paymentDateKey = clean(req.body.paymentDate);
    const transactionReference = clean(req.body.transactionReference).slice(0, 120);
    const note = clean(req.body.note).slice(0, 500);

    if (amount === null || amount <= 0 || !PAYMENT_METHODS.some((item) => item.value === method) ||
        !isDateKey(paymentDateKey) || toUtcDate(paymentDateKey) > todayStart()) {
      return res.status(400).send("Enter a positive payment amount, valid payment method and payment date not later than today.");
    }

    if (!isId(req.params.id)) return res.status(404).send("Invoice not found.");

    const session = await mongoose.startSession();
    const paymentId = new mongoose.Types.ObjectId();
    const paymentNumber = makeNumber("EDU-RCP");

    try {
      let invoiceId = null;
      await session.withTransaction(async () => {
        const invoice = await FeeInvoice.findOne({
          _id: req.params.id,
          school: req.user.school,
        }).session(session);

        if (!invoice) throw routeError("Invoice not found.", 404);
        if (invoice.status === "cancelled") {
          throw routeError("Payments cannot be recorded against a cancelled invoice.", 409);
        }
        if (amount > invoice.balance + 0.005) {
          throw routeError("The payment is greater than the remaining invoice balance.", 409);
        }

        invoice.amountPaid = roundMoney(invoice.amountPaid + amount);
        invoice.balance = roundMoney(invoice.netAmount - invoice.amountPaid);
        invoice.status = invoice.balance <= 0.005
          ? "paid"
          : "partially_paid";
        await invoice.save({ session });

        const payment = new FeePayment({
          _id: paymentId,
          school: req.user.school,
          invoice: invoice._id,
          paymentNumber,
          student: invoice.student,
          class: invoice.class,
          className: invoice.className,
          academicSession: invoice.academicSession,
          term: invoice.term,
          amount,
          invoiceTotal: invoice.netAmount,
          paidAfter: invoice.amountPaid,
          balanceAfter: invoice.balance,
          currency: invoice.currency,
          method,
          transactionReference,
          paymentDate: toUtcDate(paymentDateKey),
          note,
          receivedBy: req.user._id,
          recordedAt: new Date(),
        });
        await payment.save({ session });
        invoiceId = invoice._id.toString();
      });

      return res.redirect("/admin/finance/invoices/" + invoiceId + "?payment=1");
    } catch (error) {
      console.error("RECORD FEE PAYMENT ERROR:", error);
      return res.status(error.statusCode || 500).send(
        error.statusCode ? error.message : "The payment could not be recorded. No receipt was issued.",
      );
    } finally {
      await session.endSession();
    }
  },
);

router.get(
  "/admin/finance/receipts/:paymentId",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      if (!isId(req.params.paymentId)) return res.status(404).send("Receipt not found.");

      const payment = await FeePayment.findOne({
        _id: req.params.paymentId,
        school: req.user.school,
      })
        .populate("student", "firstName middleName lastName admissionNumber parentName parentPhone")
        .populate("invoice", "invoiceNumber")
        .populate("receivedBy", "firstName lastName")
        .lean();

      if (!payment) return res.status(404).send("Receipt not found.");

      return res.render("admin/finance/receipt", {
        title: payment.paymentNumber + " — Receipt",
        user: req.user,
        school: req.school,
        payment,
        formatMoney,
        dateKey,
        paymentMethodLabel: PAYMENT_METHODS.find((item) => item.value === payment.method)?.label || payment.method,
      });
    } catch (error) {
      console.error("PRINT RECEIPT ERROR:", error);
      return res.status(500).send("Unable to load this receipt.");
    }
  },
);

/* =========================================================
   FINANCIAL REPORTS
========================================================= */

router.get(
  "/admin/finance/reports",
  protect,
  requireRole("school_admin"),
  loadSchool,
  async (req, res) => {
    try {
      const selectedSession = clean(req.query.session);
      const selectedTerm = clean(req.query.term);
      const invoiceFilter = {
        school: new mongoose.Types.ObjectId(req.user.school),
        status: { $ne: "cancelled" },
      };
      const paymentFilter = {
        school: new mongoose.Types.ObjectId(req.user.school),
      };

      if (selectedSession) {
        invoiceFilter.academicSession = selectedSession;
        paymentFilter.academicSession = selectedSession;
      }
      if (TERMS.includes(selectedTerm)) {
        invoiceFilter.term = selectedTerm;
        paymentFilter.term = selectedTerm;
      }

      const today = todayStart();
      const [summaryRows, classSummary, paymentMethods, recentPayments, sessions] =
        await Promise.all([
          FeeInvoice.aggregate([
            { $match: invoiceFilter },
            {
              $group: {
                _id: null,
                invoiceCount: { $sum: 1 },
                billed: { $sum: "$netAmount" },
                collected: { $sum: "$amountPaid" },
                outstanding: { $sum: "$balance" },
                overdue: {
                  $sum: {
                    $cond: [
                      { $and: [{ $gt: ["$balance", 0] }, { $lt: ["$dueDate", today] }] },
                      "$balance",
                      0,
                    ],
                  },
                },
              },
            },
          ]),
          FeeInvoice.aggregate([
            { $match: invoiceFilter },
            {
              $group: {
                _id: "$className",
                invoiceCount: { $sum: 1 },
                billed: { $sum: "$netAmount" },
                collected: { $sum: "$amountPaid" },
                outstanding: { $sum: "$balance" },
              },
            },
            { $sort: { outstanding: -1, _id: 1 } },
          ]),
          FeePayment.aggregate([
            { $match: paymentFilter },
            {
              $group: {
                _id: "$method",
                count: { $sum: 1 },
                amount: { $sum: "$amount" },
              },
            },
            { $sort: { amount: -1 } },
          ]),
          FeePayment.find(paymentFilter)
            .sort({ paymentDate: -1, createdAt: -1 })
            .limit(12)
            .populate("student", "firstName middleName lastName admissionNumber")
            .populate("receivedBy", "firstName lastName")
            .lean(),
          FeeInvoice.distinct("academicSession", { school: req.user.school }),
        ]);

      const summary = summaryRows[0] || {
        invoiceCount: 0,
        billed: 0,
        collected: 0,
        outstanding: 0,
        overdue: 0,
      };

      return res.render("admin/finance/reports", {
        title: "Financial Reports — Eduvera",
        user: req.user,
        school: req.school,
        summary,
        classSummary,
        paymentMethods: paymentMethods.map((item) => ({
          ...item,
          label: PAYMENT_METHODS.find((method) => method.value === item._id)?.label || item._id,
        })),
        recentPayments,
        sessions: sessions.sort().reverse(),
        selectedSession,
        selectedTerm,
        formatMoney,
      });
    } catch (error) {
      console.error("FINANCE REPORT ERROR:", error);
      return res.status(500).send("Unable to generate financial reports.");
    }
  },
);

module.exports = router;
