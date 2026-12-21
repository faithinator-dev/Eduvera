const express = require("express");
const path = require("path");
const cookieParser = require("cookie-parser");
const mongoose = require("mongoose");
require("dotenv").config();

const { validateEnvironment } = require("./config/env");
const environmentCheck = validateEnvironment(process.env);

if (environmentCheck.errors.length) {
  console.error("Eduvera startup configuration is invalid:");
  environmentCheck.errors.forEach((message) => console.error("- " + message));
  process.exit(1);
}

environmentCheck.warnings.forEach((message) => {
  console.warn("Eduvera configuration warning: " + message);
});

const connectDB = require("./config/db");
const { startServer } = require("./config/startup");
const { csrfProtection } = require("./middleware/csrf");
const { securityHeaders } = require("./middleware/securityHeaders");
const { notFoundHandler, errorHandler } = require("./middleware/errorHandler");
const authRoutes = require("./routes/auth");
const portalEntryRoutes = require("./routes/portalEntry");
const roleManagementRoutes = require("./routes/roleManagement");
const { tenantContext } = require("./middleware/tenant");
const subscriptionRoutes = require("./routes/subscription");
const adminRoutes = require("./routes/admin");
const adminWorkspaceRoutes = require("./routes/adminWorkspace");
const senateRoutes = require("./routes/senate");
const mediaRoutes = require("./routes/media");
const studentRoutes = require("./routes/students");
const classRoutes = require("./routes/classes");
const subjectRoutes = require("./routes/subjects");
const teacherRoutes = require("./routes/teachers");
const teacherPortalRoutes = require("./routes/teacher");
const attendanceRoutes = require("./routes/attendance");
const timetableRoutes = require("./routes/timetable");
const examinationRoutes = require("./routes/examinations");
const financeRoutes = require("./routes/finance");
const portalRoutes = require("./routes/portal");
const communicationsRoutes = require("./routes/communications");
const operationsRoutes = require("./routes/operations");
const libraryRoutes = require("./routes/library");
const digitalLibraryRoutes = require("./routes/digitalLibrary");
const hrRoutes = require("./routes/hr");
const payrollRoutes = require("./routes/payroll");
const analyticsRoutes = require("./routes/analytics");
const admissionsRoutes = require("./routes/admissions");
const siteRoutes = require("./routes/site");

const app = express();
const PORT = process.env.PORT || 3000;
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
let httpServer;
let shuttingDown = false;

app.disable("x-powered-by");
app.use(securityHeaders());

app.use(express.json({ verify: (req, res, buffer) => { req.rawBody = Buffer.from(buffer); } }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, "public")));
app.use(tenantContext());
app.get("/favicon.ico", (req, res) => res.redirect(302, "/assets/images/logo.jpg"));
app.use(csrfProtection());

app.get("/", (req, res) => {
  if (req.school) {
    if (req.school.portalSettings?.homepageMode === "portal-only") {
      return res.redirect("/student-portal");
    }

    return res.render("school/home", {
      title: req.school.name + " — Eduvera",
      school: req.school
    });
  }

  const canonicalUrl = process.env.APP_URL
    ? String(process.env.APP_URL).replace(/\/$/, "")
    : "http://localhost:" + PORT;

  res.render("index", {
    title: "Eduvera — School Management for Modern Education",
    canonicalUrl,
  });
});
app.get("/privacy", (req, res) => res.render("privacy", { title: "Privacy Policy — Eduvera" }));
app.get("/terms", (req, res) => res.render("terms", { title: "Terms of Service — Eduvera" }));

app.use("/", siteRoutes);
app.use("/", authRoutes);
app.use("/", portalEntryRoutes);
app.use("/", subscriptionRoutes);
app.use("/", mediaRoutes);
app.use("/admin", adminRoutes);
app.use("/admin", roleManagementRoutes);
app.use("/admin", adminWorkspaceRoutes);
app.use("/admin", senateRoutes);
app.use("/admin", studentRoutes);
app.use("/admin", classRoutes);
app.use("/admin", subjectRoutes);
app.use("/admin", teacherRoutes);
app.use("/teacher", teacherPortalRoutes);
app.use("/", attendanceRoutes);
app.use("/", timetableRoutes);
app.use("/", examinationRoutes);
app.use("/", financeRoutes);
app.use("/", portalRoutes);
app.use("/", communicationsRoutes);
app.use("/admin", operationsRoutes);
app.use("/admin", libraryRoutes);
app.use("/", digitalLibraryRoutes);
app.use("/", hrRoutes);
app.use("/", payrollRoutes);
app.use("/", analyticsRoutes);
app.use("/", admissionsRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

if (require.main === module) {
  startServer({
    connect: connectDB,
    listen: () => {
      httpServer = app.listen(PORT, () => console.log("Eduvera listening on configured port."));
      return httpServer;
    },
  }).catch(() => {
    process.exitCode = 1;
  });
}

const shutdown = async (signal) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.info("SHUTDOWN_STARTED:", signal);

  const closeHttp = httpServer
    ? new Promise((resolve) => httpServer.close(() => resolve()))
    : Promise.resolve();

  await Promise.all([
    closeHttp,
    mongoose.disconnect().catch((error) => {
      console.error("DATABASE_SHUTDOWN_FAILED:", error?.name || "Error");
    }),
  ]);

  console.info("SHUTDOWN_COMPLETE");
  process.exit(0);
};

if (require.main === module) {
  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));
}

module.exports = { app };
