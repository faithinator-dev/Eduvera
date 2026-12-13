const express = require("express");
const jwt = require("jsonwebtoken");

const User = require("../models/User");
const School = require("../models/School");
const { createRateLimiter } = require("../middleware/rateLimit");

const loginRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Too many sign-in attempts. Please wait 15 minutes before trying again."
});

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
  res.cookie("ed_token", token, {
    httpOnly: true,

    secure: process.env.NODE_ENV === "production",

    sameSite: "lax",

    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
};

/* =========================================================
   LOGIN PAGE
========================================================= */

router.get("/login", (req, res) => {
  res.render("auth/login", {
    title: "Sign In — Eduvera",

    error: null,
  });
});

/* =========================================================
   REGISTER PAGE
========================================================= */

router.get("/register-school", (req, res) => {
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
  try {
    /*
     * Support multiple possible field names.
     * This prevents the form/server naming mismatch
     * that was causing "Please fill in all required fields."
     */

    const schoolName = value(req.body.schoolName, req.body.school_name);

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

    const existingUser = await User.findOne({
      email: normalizedAdminEmail,
    });

    if (existingUser) {
      return res.status(400).render("auth/register-school", {
        title: "Register Your School — Eduvera",

        error: "An account with this email already exists.",

        formData: req.body,
      });
    }

    /* =================================================
               CREATE SCHOOL
            ================================================= */

    const school = await School.create({
      name: schoolName,

      slug,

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

        role: "school_admin",

        isActive: true,
      });

      console.log("SCHOOL CREATED:", school._id.toString());

      console.log("ADMIN CREATED:", user._id.toString());

      /* =============================================
                   LOGIN IMMEDIATELY
                ============================================= */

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
    console.error("REGISTER ERROR:", error);

    return res.status(500).render("auth/register-school", {
      title: "Register Your School — Eduvera",

      error:
        error.code === 11000
          ? "Some of these details already exist."
          : error.message,

      formData: req.body,
    });
  }
});

/* =========================================================
   LOGIN
========================================================= */

router.post("/login", loginRateLimit, async (req, res) => {
  try {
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
        title: "Sign In — Eduvera",

        error: "Email and password are required.",
      });
    }

    console.log("LOGIN ATTEMPT:", email);

    /*
     * User.password is select:false,
     * so explicitly select it.
     */

    const matchingUsers = await User.find({ email })
      .limit(2)
      .select("+password");

    if (matchingUsers.length > 1) {
      return res.status(409).render("auth/login", {
        title: "Sign In — Eduvera",
        error: "This email is linked to more than one school account. Contact your school administrator to use a unique sign-in email.",
      });
    }

    const user = matchingUsers[0];

    if (!user) {
      console.log("LOGIN USER NOT FOUND:", email);

      return res.status(401).render("auth/login", {
        title: "Sign In — Eduvera",

        error: "User account not found.",
      });
    }

    console.log("LOGIN USER FOUND:", user._id.toString());

    if (!user.isActive) {
      return res.status(403).render("auth/login", {
        title: "Sign In — Eduvera",

        error: "Your account has been deactivated.",
      });
    }

    const passwordMatch = await user.comparePassword(password);

    if (!passwordMatch) {
      console.log("LOGIN PASSWORD FAILED:", email);

      return res.status(401).render("auth/login", {
        title: "Sign In — Eduvera",

        error: "Incorrect password.",
      });
    }

    user.lastLogin = new Date();

    await user.save({
      validateBeforeSave: false,
    });

    const token = createToken(user);

    setAuthCookie(res, token);

    console.log("LOGIN SUCCESS:", email);

    switch (user.role) {
      case "school_admin":
        return res.redirect("/admin/dashboard");

      case "teacher":
        return res.redirect("/teacher/dashboard");

      case "staff":
        return res.redirect("/staff/dashboard");

      case "student":
        return res.redirect("/student/dashboard");

      case "parent":
        return res.redirect("/parent/dashboard");

      default:
        return res.redirect("/");
    }
  } catch (error) {
    console.error("LOGIN ERROR:", error);

    return res.status(500).render("auth/login", {
      title: "Sign In — Eduvera",

      error: "Unable to sign in right now. Please try again.",
    });
  }
});

/* =========================================================
   LOGOUT
========================================================= */

router.post("/logout", (req, res) => {
  res.clearCookie("ed_token");

  res.redirect("/login");
});

module.exports = router;
