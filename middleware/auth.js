const jwt = require("jsonwebtoken");
const User = require("../models/User");

const protect = async (req, res, next) => {
  try {
    const token = req.cookies.ed_token;

    if (!token) {
      return res.redirect("/login");
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Support current and older token formats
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

    // Actual MongoDB User document
    req.user = user;

    // Original decoded JWT
    req.auth = decoded;

    next();
  } catch (error) {
    console.error("AUTH ERROR:", error.message);

    res.clearCookie("ed_token");

    return res.redirect("/login");
  }
};

const requireRole = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.redirect("/login");
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).send("Access denied.");
    }

    next();
  };
};

module.exports = {
  protect,
  requireRole,
};
