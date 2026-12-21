const express = require("express");
const jwt = require("jsonwebtoken");

const User = require("../models/User");
const School = require("../models/School");
const { createRateLimiter } = require("../middleware/rateLimit");
const { authCookieOptions, clearAuthCookie } = require("../config/cookies");
const { RESERVED_SUBDOMAINS } = require("../middleware/tenant");
const { PORTAL_ROLES } = require("../config/roles");

const loginRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Too many sign-in attempts. Please wait 15 minutes before trying again."
});

const LOGIN_FAILURE_MESSAGE = "Invalid email or password.";

const registrationRateLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: "Too many school registration attempts. Please try again in an hour."
});

const router = express.Router();

/* =========================================================
   HELPERS
========================================================= */

const value = (...values) => {
  for (const item of values) {
    if (item !== undefined && item !== null && String(item).trim() !== "") {
      return String(item).trim();
    }
  }

  return "";
};

const createSlug = (name) => {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
};

const createToken = (user) => {
  return jwt.sign(
    {
      userId: user._id.toString(),
      role: user.role,
      school: user.school.toString(),
    },
    process.env.JWT_SECRET,
    {
      expiresIn: "7d",
    },
  );
};

const setAuthCookie = (res, token) => {
  res.cookie("ed_token", token, authCookieOptions());
};

/* =========================================================
   LOGIN PAGE
========================================================= */

router.get("/login", (req, res) => {
  const portal = Object.prototype.hasOwnProperty.call(PORTAL_ROLES, req.query.portal)
    ? req.query.portal
    : "";
  res.render("auth/login", {
    title: "Sign In — " + (req.school?.name || "Eduvera"),
    school: req.school || null,
    portal,
    error: req.query.registered === "1"
      ? "Your school is registered. Sign in to continue."
      : null,
  });
});

/* =========================================================
   REGISTER PAGE
========================================================= */

router.get("/register-school", (req, res) => {
  if (req.isTenantHost) return res.status(404).send("School registration is available from the main Eduvera website.");
  res.render("auth/register-school", {
    title: "Register Your School — Eduvera",

    error: null,

    formData: {},
  });
});

/* =========================================================
   REGISTER SCHOOL
========================================================= */

router.post("/register-school", registrationRateLimit, async (req, res) => {
  if (req.isTenantHost) return res.status(404).send("School registration is available from the main Eduvera website.");
  try {
    /*
     * Support multiple possible field names.
     * This prevents the form/server naming mismatch
     * that was causing "Please fill in all required fields."
     */

    const schoolName = value(req.body.schoolName, req.body.school_name);
    const requestedSubdomain = value(req.body.subdomain).toLowerCase();
    const homepageMode = req.body.homepageMode === "portal-only" ? "portal-only" : "website";

    const schoolEmail = value(req.body.schoolEmail, req.body.school_email);

    const schoolPhone = value(
      req.body.schoolPhone,
      req.body.school_phone,
      req.body.phone,
    );

    const address = value(
      req.body.address,
      req.body.schoolAddress,
      req.body.school_address,
    );

    const state = value(
      req.body.state,
      req.body.schoolState,
      req.body.school_state,
    );

    const country =
      value(
        req.body.country,
        req.body.schoolCountry,
        req.body.school_country,
      ) || "Nigeria";

    const firstName = value(
      req.body.firstName,
      req.body.adminFirstName,
      req.body.admin_first_name,
      req.body.firstname,
    );

    const lastName = value(
      req.body.lastName,
      req.body.adminLastName,
      req.body.admin_last_name,
      req.body.lastname,
    );

    const email = value(
      req.body.email,
      req.body.adminEmail,
      req.body.admin_email,
    ).toLowerCase();

    const password = value(
      req.body.password,
      req.body.adminPassword,
      req.body.admin_password,
    );

    const confirmPassword = value(
      req.body.confirmPassword,
      req.body.confirm_password,
      req.body.passwordConfirmation,
      req.body.password_confirmation,
    );

    /* =================================================
               REQUIRED FIELD CHECK
            ================================================= */

    if (
      !schoolName ||
      !schoolEmail ||
      !firstName ||
      !lastName ||
      !email ||
      !password
    ) {
      console.log("REGISTER MISSING FIELD:", {
        schoolName: !!schoolName,

        schoolEmail: !!schoolEmail,

        firstName: !!firstName,

        lastName: !!lastName,

        email: !!email,

        password: !!password,

        confirmPassword: !!confirmPassword,
      });

      return res.status(400).render("auth/register-school", {
        title: "Register Your School — Eduvera",

        error: "Please fill in all required fields.",

        formData: req.body,
      });
    }

    /* =================================================
               PASSWORD VALIDATION
            ================================================= */

    if (password.length < 8) {
      return res.status(400).render("auth/register-school", {
        title: "Register Your School — Eduvera",

        error: "Password must be at least 8 characters.",

        formData: req.body,
      });
    }

    if (confirmPassword && password !== confirmPassword) {
      return res.status(400).render("auth/register-school", {
        title: "Register Your School — Eduvera",

        error: "Passwords do not match.",

        formData: req.body,
      });
    }

    /* =================================================
               NORMALIZE EMAILS
            ================================================= */

    const normalizedSchoolEmail = schoolEmail.trim().toLowerCase();

    const normalizedAdminEmail = email.trim().toLowerCase();

    /* =================================================
               CREATE SLUG
            ================================================= */

    let slug = createSlug(schoolName);

    if (!slug) {
      slug = `school-${Date.now()}`;
    }

    const generatedSubdomain = slug
      .slice(0, 63)
      .replace(/-+$/g, "") || "school-" + Date.now();
    const subdomain = requestedSubdomain || generatedSubdomain;
    if (
      !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(subdomain) ||
      RESERVED_SUBDOMAINS.has(subdomain)
    ) {
      return res.status(400).render("auth/register-school", {
        title: "Register Your School — Eduvera",
        error: "Choose a valid school address. Use letters, numbers and hyphens only, and avoid reserved names.",
        formData: req.body,
      });
    }

    /* =================================================
               CHECK EXISTING SCHOOL
            ================================================= */

    const existingSchool = await School.findOne({
      $or: [
        {
          email: normalizedSchoolEmail,
        },

        {
          slug,
        },
        {
          subdomain,
        },
        {
          slug: subdomain,
        },
        {
          subdomain: slug,
        },
      ],
    });

    if (existingSchool) {
      return res.status(400).render("auth/register-school", {
        title: "Register Your School — Eduvera",

        error: "A school with this email or name already exists.",

        formData: req.body,
      });
    }

    /* =================================================
               CHECK EXISTING ADMIN EMAIL
            ================================================= */

    /* =================================================
               CREATE SCHOOL
            ================================================= */

    const school = await School.create({
      name: schoolName,

      slug,

      subdomain,

      portalSettings: { homepageMode },

      email: normalizedSchoolEmail,

      phone: schoolPhone,

      address,

      country,

      state,

      status: "active",

      subscription: {
        plan: null,
        status: "pending"
      },
    });

    try {
      /* =============================================
                   CREATE ADMIN USER
                ============================================= */

      const user = await User.create({
        school: school._id,

        firstName,

        lastName,

        email: normalizedAdminEmail,

        password,

        role: "school_super_admin",

        isActive: true,
      });

      console.log("SCHOOL CREATED:", school._id.toString());

      console.log("ADMIN CREATED:", user._id.toString());

      /* =============================================
                   LOGIN IMMEDIATELY
                ============================================= */

      if (process.env.NODE_ENV === "production") {
        const baseDomain = String(process.env.APP_BASE_DOMAIN || "eduvera.com")
          .replace(/^https?:\/\//, "")
          .replace(/\/$/, "");
        clearAuthCookie(res);
        return res.redirect(302, "https://" + subdomain + "." + baseDomain + "/login?registered=1");
      }

      const token = createToken(user);
      setAuthCookie(res, token);
      return res.redirect("/admin/subscription");
    } catch (userError) {
      /*
       * If the admin account fails,
       * remove the school so we don't
       * leave half-created data.
       */

      await School.findByIdAndDelete(school._id);

      throw userError;
    }
  } catch (error) {
    console.error("REGISTER_ERROR:", error?.name || "Error");

    return res.status(500).render("auth/register-school", {
      title: "Register Your School — Eduvera",

      error:
        error.code === 11000
          ? "Some of these details already exist."
          : "Unable to register the school right now. Please try again.",

      formData: req.body,
    });
  }
});

/* =========================================================
   LOGIN
========================================================= */

router.post("/login", loginRateLimit, async (req, res) => {
  try {
    const portal = Object.prototype.hasOwnProperty.call(PORTAL_ROLES, req.body.portal)
      ? req.body.portal
      : "";

    if (!req.school && process.env.NODE_ENV === "production") {
      return res.status(400).render("auth/login", {
        title: "Sign In — Eduvera",
        school: null,
        portal,
        error: "Open your school's Eduvera address to sign in, for example school.eduvera.com.",
      });
    }
    const email = value(
      req.body.email,
      req.body.adminEmail,
      req.body.admin_email,
    ).toLowerCase();

    const password = value(
      req.body.password,
      req.body.adminPassword,
      req.body.admin_password,
    );

    if (!email || !password) {
      return res.status(400).render("auth/login", {
        title: "Sign In — " + (req.school?.name || "Eduvera"),
        school: req.school || null,
        portal,
        error: "Email and password are required.",
      });
    }

    // Never write login identifiers or credentials to application logs.

    /*
     * User.password is select:false,
     * so explicitly select it.
     */

    const matchingUsers = req.school
      ? await User.find({ school: req.school._id, email }).limit(2).select("+password")
      : await User.find({ email }).limit(2).select("+password");

    if (matchingUsers.length > 1) {
      return res.status(401).render("auth/login", {
        title: "Sign In — " + (req.school?.name || "Eduvera"),
        school: req.school || null,
        portal,
        error: LOGIN_FAILURE_MESSAGE,
      });
    }

    const user = matchingUsers[0];

    if (!user) {
      return res.status(401).render("auth/login", {
        title: "Sign In — " + (req.school?.name || "Eduvera"),
        school: req.school || null,
        portal,
        error: LOGIN_FAILURE_MESSAGE,
      });
    }

    if (!user.isActive) {
      return res.status(401).render("auth/login", {
        title: "Sign In — " + (req.school?.name || "Eduvera"),
        school: req.school || null,
        portal,
        error: LOGIN_FAILURE_MESSAGE,
      });
    }

    const passwordMatch = await user.comparePassword(password);

    if (!passwordMatch || (portal && !PORTAL_ROLES[portal].includes(user.role))) {
      return res.status(401).render("auth/login", {
        title: "Sign In — " + (req.school?.name || "Eduvera"),
        school: req.school || null,
        portal,
        error: LOGIN_FAILURE_MESSAGE,
      });
    }

    user.lastLogin = new Date();

    await user.save({
      validateBeforeSave: false,
    });

    const token = createToken(user);

    setAuthCookie(res, token);

    console.info("AUTH_LOGIN_SUCCESS");

    switch (user.role) {
      case "school_super_admin":
      case "school_admin":
        return res.redirect("/admin/dashboard");

      case "teacher":
      case "sub_teacher":
      case "bursar":
      case "librarian":
      case "staff":
        return res.redirect("/staff");

      case "student":
        return res.redirect("/student-portal");

      case "parent":
        return res.redirect("/parent-portal");

      default:
        return res.redirect("/");
    }
  } catch (error) {
    console.error("AUTH_LOGIN_ERROR:", error?.name || "Error");

    return res.status(500).render("auth/login", {
      title: "Sign In — " + (req.school?.name || "Eduvera"),
      school: req.school || null,
      portal: "",
      error: "Unable to sign in right now. Please try again.",
    });
  }
});

/* =========================================================
   LOGOUT
========================================================= */

router.post("/logout", (req, res) => {
  clearAuthCookie(res);

  res.redirect("/login");
});

module.exports = router;
