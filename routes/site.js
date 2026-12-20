const express = require("express");
const BlogComment = require("../models/BlogComment");
const ContactMessage = require("../models/ContactMessage");
const blogPosts = require("../content/blogPosts");
const { createRateLimiter } = require("../middleware/rateLimit");
const { FEATURES, PLAN_FEATURES } = require("../config/subscriptionFeatures");

const router = express.Router();
const commentLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: "You have submitted several comments. Please try again later."
});
const contactLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 3,
  message: "Too many contact requests. Please try again later."
});

const canonical = (req) => {
  const base = process.env.APP_URL
    ? String(process.env.APP_URL).replace(/\/$/, "")
    : "http://localhost:" + (process.env.PORT || 3000);
  return base + req.path;
};

const renderPage = (view, title) => (req, res) => res.render(view, {
  title: title + " — Eduvera",
  canonicalUrl: canonical(req)
});

router.get("/how-it-works", renderPage("how-it-works", "How Eduvera Works"));
router.get("/register-guide", renderPage("register-guide", "How to Register Your School"));
router.get("/pricing", (req, res) => {
  res.render("pricing", {
    title: "Plans and Pricing — Eduvera",
    canonicalUrl: canonical(req),
    features: FEATURES,
    planFeatures: PLAN_FEATURES
  });
});
router.get("/faq", renderPage("faq", "Frequently Asked Questions"));
router.get("/about", renderPage("about", "About Eduvera"));

router.get("/contact", (req, res) => {
  res.render("contact", {
    title: "Contact Eduvera — Eduvera",
    canonicalUrl: canonical(req),
    sent: req.query.sent === "1",
    error: null
  });
});

router.post("/contact", contactLimit, async (req, res, next) => {
  try {
    if (String(req.body.website || "").trim()) return res.redirect("/contact?sent=1");
    const name = String(req.body.name || "").trim().replace(/\s+/g, " ");
    const email = String(req.body.email || "").trim().toLowerCase();
    const school = String(req.body.school || "").trim();
    const topic = String(req.body.topic || "").trim();
    const message = String(req.body.message || "").trim();
    const topics = ["School registration", "Subscription and billing", "Product information", "Technical support", "Other enquiry"];
    if (name.length < 2 || name.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160 || school.length > 120 || !topics.includes(topic) || message.length < 10 || message.length > 2000) {
      return res.status(400).render("contact", {
        title: "Contact Eduvera — Eduvera",
        canonicalUrl: canonical(req),
        sent: false,
        error: "Please check the form and enter valid contact details and a message."
      });
    }
    await ContactMessage.create({ name, email, school, topic, message });
    return res.redirect(303, "/contact?sent=1");
  } catch (error) {
    return next(error);
  }
});

router.get("/blog", (req, res) => {
  res.render("blog/index", {
    title: "Eduvera Blog — Ideas for Better School Operations",
    canonicalUrl: canonical(req),
    posts: [...blogPosts].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
  });
});

router.get("/blog/:slug", async (req, res, next) => {
  try {
    const post = blogPosts.find((item) => item.slug === req.params.slug);
    if (!post) return next();
    const comments = await BlogComment.find({
      postSlug: post.slug,
      status: "published"
    }).sort({ createdAt: -1 }).limit(100).lean();
    return res.render("blog/show", {
      title: post.title + " — Eduvera Blog",
      canonicalUrl: canonical(req),
      post,
      comments,
      commentError: null,
      commentSuccess: req.query.commented === "1"
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/blog/:slug/comments", commentLimit, async (req, res, next) => {
  try {
    const post = blogPosts.find((item) => item.slug === req.params.slug);
    if (!post) return res.status(404).send("Article not found.");
    if (String(req.body.website || "").trim()) return res.redirect("/blog/" + post.slug);
    const name = String(req.body.name || "").trim().replace(/\s+/g, " ");
    const body = String(req.body.body || "").trim();
    if (name.length < 2 || name.length > 70 || body.length < 3 || body.length > 1500) {
      const comments = await BlogComment.find({ postSlug: post.slug, status: "published" }).sort({ createdAt: -1 }).limit(100).lean();
      return res.status(400).render("blog/show", {
        title: post.title + " — Eduvera Blog",
        canonicalUrl: canonical(req),
        post,
        comments,
        commentError: "Enter your name and a comment between 3 and 1,500 characters.",
        commentSuccess: false
      });
    }
    await BlogComment.create({ postSlug: post.slug, name, body, status: "published" });
    return res.redirect(303, "/blog/" + post.slug + "?commented=1#comments");
  } catch (error) {
    return next(error);
  }
});

module.exports = router;