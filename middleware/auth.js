const jwt = require("jsonwebtoken");
const User = require("../models/User");
const School = require("../models/School");

const protect = async (req, res, next) => {
  try {
    const token = req.cookies.ed_token;
    if (!token) return res.redirect("/login");
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const userId = decoded.userId || decoded.id || decoded._id;
    if (!userId) {
      res.clearCookie("ed_token");
      return res.redirect("/login");
    }
    const user = await User.findById(userId).select("-password");
    if (!user) {
      console.error("AUTH USER NOT FOUND:", userId);
      res.clearCookie("ed_token");
      return res.redirect("/login");
    }
    if (!user.isActive) {
      res.clearCookie("ed_token");
      return res.status(403).send("Your account has been deactivated.");
    }
    req.user = user;
    req.auth = decoded;

    const billingRoute = req.path.startsWith("/admin/subscription") || req.path === "/billing/paystack/callback";
    if (!billingRoute) {
      const school = await School.findById(user.school).select("subscription status");
      if (!school) return res.status(404).send("School account not found.");
      const subscription = school.subscription || {};
      const active = subscription.status === "active" && subscription.periodEnd && new Date(subscription.periodEnd) > new Date();
      if (!active) {
        if (subscription.status === "active" && subscription.periodEnd && new Date(subscription.periodEnd) <= new Date()) {
          school.subscription.status = "expired";
          await school.save();
        }
        return res.redirect("/admin/subscription");
      }
    }
    return next();
  } catch (error) {
    console.error("AUTH ERROR:", error.message);
    res.clearCookie("ed_token");
    return res.redirect("/login");
  }
};

const requireRole = (...roles) => (req, res, next) => {
  if (!req.user) return res.redirect("/login");
  if (!roles.includes(req.user.role)) return res.status(403).send("Access denied.");
  next();
};

module.exports = { protect, requireRole };
