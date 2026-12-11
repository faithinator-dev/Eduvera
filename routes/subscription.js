const express = require("express");
const crypto = require("crypto");
const mongoose = require("mongoose");
const School = require("../models/School");
const SubscriptionPayment = require("../models/SubscriptionPayment");
const SubscriptionRequest = require("../models/SubscriptionRequest");
const { protect, requireRole } = require("../middleware/auth");

const router = express.Router();

const PLAN_DETAILS = {
  starter: { name: "Starter", description: "Essential school administration for smaller schools.", features: ["Core student and class management", "Attendance, timetable and examinations", "Fees, receipts and parent/student portals"] },
  growth: { name: "Growth", description: "More capacity and operational tools for growing schools.", features: ["Everything in Starter", "Library and transport management", "Staff management and communications"] },
  professional: { name: "Professional", description: "Advanced operations and insight for established schools.", features: ["Everything in Growth", "Payroll and advanced analytics", "Admissions and advanced administration"] },
  custom: { name: "Custom / Enterprise", description: "A tailored agreement for school groups and complex requirements.", features: ["Tailored capacity and commercial terms", "Multi-campus and integration discussions", "Dedicated onboarding and support options"] }
};

const clean = (value, max = 160) => String(value ?? "").trim().slice(0, max);
const configuredPrice = (plan, interval) => {
  const key = "EDUVERA_PLAN_" + plan.toUpperCase() + "_" + interval.toUpperCase() + "_NGN";
  const amount = Number(process.env[key]);
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) : null;
};

const getPlans = () => Object.entries(PLAN_DETAILS).map(([key, details]) => ({
  key,
  ...details,
  monthlyKobo: key === "custom" ? null : configuredPrice(key, "monthly"),
  annualKobo: key === "custom" ? null : configuredPrice(key, "annual")
}));

const formatNaira = (kobo) => kobo === null ? "Custom quote" : "₦" + (kobo / 100).toLocaleString("en-NG", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

const loadSchool = async (req, res, next) => {
  try {
    const school = await School.findById(req.user.school);
    if (!school) return res.status(404).send("School account not found.");
    req.school = school;
    next();
  } catch (error) {
    console.error("SUBSCRIPTION SCHOOL ERROR:", error);
    res.status(500).send("Unable to load subscription details.");
  }
};

const addPeriod = (from, interval) => {
  const date = new Date(from);
  if (interval === "annual") date.setFullYear(date.getFullYear() + 1);
  else date.setMonth(date.getMonth() + 1);
  return date;
};

const paystackRequest = async (endpoint, body, method = "POST") => {
  if (!process.env.PAYSTACK_SECRET_KEY) throw new Error("Paystack is not configured. Add PAYSTACK_SECRET_KEY to the server environment.");
  const response = await fetch("https://api.paystack.co" + endpoint, {
    method,
    headers: { Authorization: "Bearer " + process.env.PAYSTACK_SECRET_KEY, "Content-Type": "application/json" },
    ...(method === "GET" ? {} : { body: JSON.stringify(body || {}) })
  });
  const result = await response.json();
  if (!response.ok || !result.status) throw new Error(result.message || "Payment provider request failed.");
  return result.data;
};

const activateVerifiedPayment = async (data) => {
  const reference = clean(data.reference, 120);
  if (!reference || data.status !== "success" || data.currency !== "NGN") return { applied: false, reason: "Payment is not successful." };
  const existing = await SubscriptionPayment.findOne({ reference });
  if (existing) return { applied: false, duplicate: true };

  const metadata = data.metadata || {};
  const schoolId = clean(metadata.schoolId, 64);
  const plan = clean(metadata.plan, 30);
  const interval = clean(metadata.interval, 20);
  if (!mongoose.isValidObjectId(schoolId) || !["starter", "growth", "professional"].includes(plan) || !["monthly", "annual"].includes(interval)) {
    return { applied: false, reason: "Payment metadata is invalid." };
  }

  const expectedAmount = configuredPrice(plan, interval);
  if (!expectedAmount || Number(data.amount) !== expectedAmount) return { applied: false, reason: "Payment amount does not match the configured plan price." };

  const school = await School.findById(schoolId);
  if (!school) return { applied: false, reason: "School account was not found." };

  const now = new Date();
  const currentEnd = school.subscription?.status === "active" && school.subscription?.periodEnd && new Date(school.subscription.periodEnd) > now
    ? new Date(school.subscription.periodEnd) : now;
  const periodEnd = addPeriod(currentEnd, interval);

  try {
    await SubscriptionPayment.create({
      school: school._id,
      reference,
      provider: "paystack",
      plan,
      billingInterval: interval,
      amount: Number(data.amount),
      currency: "NGN",
      status: "success",
      paidAt: data.paid_at ? new Date(data.paid_at) : now,
      channel: clean(data.channel, 40),
      gatewayTransactionId: String(data.id || ""),
      gatewayData: { authorization: data.authorization ? { channel: data.authorization.channel, card_type: data.authorization.card_type, bank: data.authorization.bank } : undefined }
    });
  } catch (error) {
    if (error.code === 11000) return { applied: false, duplicate: true };
    throw error;
  }

  school.subscription = {
    ...(school.subscription?.toObject ? school.subscription.toObject() : school.subscription || {}),
    plan,
    status: "active",
    billingInterval: interval,
    periodStart: now,
    periodEnd,
    lastPaymentAt: now,
    lastPaymentReference: reference,
    cancelAtPeriodEnd: false
  };
  await school.save();
  return { applied: true, schoolId: school._id.toString() };
};

router.get("/admin/subscription", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    const [payments, requests] = await Promise.all([
      SubscriptionPayment.find({ school: req.school._id }).sort({ createdAt: -1 }).limit(20).lean(),
      SubscriptionRequest.find({ school: req.school._id }).sort({ createdAt: -1 }).limit(5).lean()
    ]);
    const plans = getPlans().map(plan => ({
      ...plan,
      monthlyLabel: formatNaira(plan.monthlyKobo),
      annualLabel: formatNaira(plan.annualKobo),
      available: plan.key === "custom" || Boolean(plan.monthlyKobo && plan.annualKobo)
    }));
    return res.render("admin/subscription/index", {
      title: "Subscription & Billing — Eduvera",
      user: req.user,
      school: req.school,
      plans,
      payments,
      requests,
      notice: clean(req.query.notice, 180),
      error: clean(req.query.error, 240),
      formatNaira,
      paystackReady: Boolean(process.env.PAYSTACK_SECRET_KEY)
    });
  } catch (error) {
    console.error("SUBSCRIPTION PAGE ERROR:", error);
    return res.status(500).send("Unable to load subscription and billing.");
  }
});

router.post("/admin/subscription/checkout", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    const plan = clean(req.body.plan, 30);
    const interval = clean(req.body.interval, 20);
    if (!["starter", "growth", "professional"].includes(plan) || !["monthly", "annual"].includes(interval)) {
      return res.redirect("/admin/subscription?error=Choose%20a%20valid%20paid%20plan.");
    }
    const amount = configuredPrice(plan, interval);
    if (!amount) return res.redirect("/admin/subscription?error=This%20plan%20price%20has%20not%20been%20configured%20yet.");
    if (!process.env.PAYSTACK_SECRET_KEY) return res.redirect("/admin/subscription?error=Online%20payments%20are%20not%20configured%20yet.");

    const reference = "EDV-" + req.school._id.toString() + "-" + crypto.randomBytes(12).toString("hex");
    const baseUrl = clean(process.env.APP_URL || req.protocol + "://" + req.get("host"), 240).replace(/\/$/, "");
    const data = await paystackRequest("/transaction/initialize", {
      email: req.user.email,
      amount,
      currency: "NGN",
      reference,
      callback_url: baseUrl + "/billing/paystack/callback",
      metadata: {
        schoolId: req.school._id.toString(),
        plan,
        interval,
        custom_fields: [{ display_name: "School", variable_name: "school_name", value: req.school.name }]
      }
    });
    return res.redirect(data.authorization_url);
  } catch (error) {
    console.error("PAYSTACK INITIALIZATION ERROR:", error);
    return res.redirect("/admin/subscription?error=" + encodeURIComponent(error.message || "Unable to start payment."));
  }
});

router.post("/admin/subscription/custom-request", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    const contactName = clean(req.body.contactName, 120);
    const contactEmail = clean(req.body.contactEmail, 160).toLowerCase();
    const phone = clean(req.body.phone, 40);
    const studentCount = req.body.studentCount === "" ? null : Number(req.body.studentCount);
    const requirements = clean(req.body.requirements, 2000);
    if (!contactName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail) ||
      (studentCount !== null && (!Number.isInteger(studentCount) || studentCount < 0 || studentCount > 100000))) {
      return res.redirect("/admin/subscription?error=Enter%20valid%20contact%20details%20for%20your%20custom%20plan%20request.");
    }
    await SubscriptionRequest.create({
      school: req.school._id,
      requestedBy: req.user._id,
      contactName,
      contactEmail,
      phone,
      studentCount,
      requirements
    });
    return res.redirect("/admin/subscription?notice=Your%20custom%20plan%20request%20has%20been%20recorded.");
  } catch (error) {
    console.error("CUSTOM PLAN REQUEST ERROR:", error);
    return res.redirect("/admin/subscription?error=Unable%20to%20record%20your%20request.");
  }
});

router.get("/billing/paystack/callback", protect, requireRole("school_admin"), async (req, res) => {
  try {
    const reference = clean(req.query.reference || req.query.trxref, 120);
    if (!reference) return res.redirect("/admin/subscription?error=Payment%20reference%20was%20not%20provided.");
    const data = await paystackRequest("/transaction/verify/" + encodeURIComponent(reference), null, "GET");
    if (data.status !== "success" || data.currency !== "NGN") {
      return res.redirect("/admin/subscription?error=Payment%20could%20not%20be%20verified.");
    }
    const metadata = data.metadata || {};
    if (String(metadata.schoolId || "") !== String(req.user.school)) {
      return res.status(403).send("This payment does not belong to your school.");
    }
    const result = await activateVerifiedPayment(data);
    if (!result.applied && !result.duplicate) {
      return res.redirect("/admin/subscription?error=" + encodeURIComponent(result.reason || "Payment could not be applied."));
    }
    return res.redirect("/admin/dashboard?subscription=active");
  } catch (error) {
    console.error("PAYSTACK CALLBACK ERROR:", error);
    return res.redirect("/admin/subscription?error=" + encodeURIComponent(error.message || "Payment verification failed."));
  }
});

router.post("/billing/paystack/webhook", async (req, res) => {
  try {
    const signature = req.get("x-paystack-signature");
    if (!signature || !req.rawBody || !process.env.PAYSTACK_SECRET_KEY) return res.sendStatus(400);
    const expected = crypto.createHmac("sha512", process.env.PAYSTACK_SECRET_KEY).update(req.rawBody).digest("hex");
    const supplied = Buffer.from(signature, "hex");
    const expectedBuffer = Buffer.from(expected, "hex");
    if (supplied.length !== expectedBuffer.length || !crypto.timingSafeEqual(supplied, expectedBuffer)) return res.sendStatus(401);
    if (req.body?.event === "charge.success") {
      await activateVerifiedPayment(req.body.data || {});
    }
    return res.sendStatus(200);
  } catch (error) {
    console.error("PAYSTACK WEBHOOK ERROR:", error);
    return res.sendStatus(500);
  }
});

module.exports = router;
