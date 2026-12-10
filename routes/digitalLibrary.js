const express = require("express");
const mongoose = require("mongoose");
const multer = require("multer");
const path = require("path");
const crypto = require("crypto");
const School = require("../models/School");
const Student = require("../models/Student");
const ParentStudent = require("../models/ParentStudent");
const DigitalBook = require("../models/DigitalBook");
const { protect, requireRole } = require("../middleware/auth");

const router = express.Router();
const openLibraryCache = new Map();
const clean = (value) => String(value ?? "").trim();
const validId = (value) => mongoose.isValidObjectId(value);
const MAX_PDF_BYTES = 20 * 1024 * 1024;
const MAX_COVER_BYTES = 3 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PDF_BYTES, files: 2 },
  fileFilter: (req, file, done) => {
    if (file.fieldname === "bookFile" && file.mimetype === "application/pdf") return done(null, true);
    if (file.fieldname === "coverImage" && ["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) return done(null, true);
    return done(new Error("Upload a PDF book and an optional JPG, PNG or WebP cover image."));
  }
});

const loadSchool = async (req, res, next) => {
  try {
    if (!req.user?.school) return res.status(401).send("Your account is not linked to a school.");
    req.school = await School.findById(req.user.school);
    if (!req.school) return res.status(404).send("School not found.");
    return next();
  } catch (error) {
    console.error("DIGITAL LIBRARY SCHOOL:", error);
    return res.status(500).send("Unable to load the school.");
  }
};

const bucket = () => {
  if (!mongoose.connection.db) throw new Error("Database connection is not ready.");
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: "digitalLibraryFiles" });
};

const saveBuffer = (file, schoolId, kind) => new Promise((resolve, reject) => {
  const id = new mongoose.Types.ObjectId();
  const name = kind + "-" + crypto.randomUUID() + path.extname(file.originalname || "");
  const stream = bucket().openUploadStream(name, {
    id,
    contentType: file.mimetype,
    metadata: { school: String(schoolId), kind }
  });
  stream.once("error", reject);
  stream.once("finish", () => resolve(id));
  stream.end(file.buffer);
});

const deleteFile = async (id) => {
  if (!id) return;
  try { await bucket().delete(id); }
  catch (error) { if (error.code !== "ENOENT") console.error("DIGITAL LIBRARY FILE CLEANUP:", error.message); }
};

const resolvePortalStudent = async (req) => {
  if (req.user.role === "student") {
    const student = await Student.findOne({
      school: req.user.school,
      portalUser: req.user._id,
      status: "active"
    }).select("_id").lean();
    return student ? { student } : { error: "Your active student profile is not linked to this account." };
  }

  const links = await ParentStudent.find({
    school: req.user.school,
    parent: req.user._id,
    status: "active"
  }).select("student").lean();
  const linkedIds = links.map((link) => String(link.student));
  if (!linkedIds.length) return { error: "No active student is linked to this parent account." };

  const requestedId = clean(req.query.studentId);
  const selectedId = requestedId || linkedIds[0];
  if (!validId(selectedId) || !linkedIds.includes(String(selectedId))) {
    return { error: "The selected student is not linked to this parent account." };
  }
  const student = await Student.findOne({
    _id: selectedId,
    school: req.user.school,
    status: "active"
  }).select("_id").lean();
  return student ? { student } : { error: "The selected student is not active." };
};

const fetchPublicBooks = async (query, page) => {
  const params = new URLSearchParams({ languages: "en", copyright: "false", sort: "popular", page: String(page) });
  if (query) params.set("search", query);
  const response = await fetch("https://gutendex.com/books/?" + params.toString(), {
    headers: { "Accept": "application/json", "User-Agent": "EduveraDigitalLibrary/1.0 (school reading discovery)" },
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error("The public book catalogue returned an error.");
  const payload = await response.json();
  return {
    count: Number(payload.count || 0),
    nextPage: payload.next ? page + 1 : null,
    previousPage: payload.previous && page > 1 ? page - 1 : null,
    books: (payload.results || []).filter((book) => book.copyright === false).map((book) => ({
      id: book.id,
      title: book.title,
      authors: (book.authors || []).map((author) => author.name).slice(0, 3),
      subjects: (book.subjects || []).slice(0, 3),
      cover: safeProviderUrl(book.formats?.["image/jpeg"] || ""),
      readUrl: safeProviderUrl(book.formats?.["text/html"] || book.formats?.["text/html; charset=utf-8"]) || ("https://www.gutenberg.org/ebooks/" + book.id),
      epubUrl: safeProviderUrl(book.formats?.["application/epub+zip"] || ""),
      textUrl: safeProviderUrl(book.formats?.["text/plain; charset=utf-8"] || book.formats?.["text/plain"] || ""),
      downloads: Number(book.download_count || 0)
    }))
  };
};


const safeProviderUrl = (value) => {
  try {
    const parsed = new URL(value);
    const hosts = ["www.gutenberg.org", "gutenberg.org", "aleph.gutenberg.org"];
    return parsed.protocol === "https:" && hosts.includes(parsed.hostname) ? parsed.toString() : "";
  } catch (error) { return ""; }
};

const fetchOpenLibraryBooks = async (query) => {
  const term = query || "subject:fiction";
  const cacheKey = term.toLowerCase();
  const cached = openLibraryCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.books;
  const params = new URLSearchParams({
    q: term,
    limit: "12",
    fields: "title,author_name,cover_i,key,first_publish_year,ebook_access"
  });
  const response = await fetch("https://openlibrary.org/search.json?" + params.toString(), {
    headers: { "Accept": "application/json", "User-Agent": "EduveraDigitalLibrary/1.0" },
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error("Open Library search is unavailable.");
  const payload = await response.json();
  const books = (payload.docs || []).filter((book) =>
    typeof book.key === "string" && book.key.startsWith("/works/OL") && book.key.endsWith("W")
  ).map((book) => ({
    title: book.title || "Untitled",
    authors: (book.author_name || []).slice(0, 2),
    year: book.first_publish_year || "",
    cover: Number.isInteger(book.cover_i) ? "https://covers.openlibrary.org/b/id/" + book.cover_i + "-M.jpg" : "",
    url: "https://openlibrary.org" + book.key,
    access: book.ebook_access || "no_ebook"
  }));
  openLibraryCache.set(cacheKey, { books, expiresAt: Date.now() + 15 * 60 * 1000 });
  if (openLibraryCache.size > 30) openLibraryCache.delete(openLibraryCache.keys().next().value);
  return books;
};

const portalPage = async (req, res) => {
  try {
    const portal = await resolvePortalStudent(req);
    if (portal.error) return res.status(403).send(portal.error);
    const [school, schoolBooks] = await Promise.all([
      School.findById(req.user.school).select("name").lean(),
      DigitalBook.find({ school: req.user.school, status: "active" })
        .select("title author category description fileName fileSize coverFileId createdAt")
        .sort({ title: 1 }).lean()
    ]);
    if (!school) return res.status(404).send("School not found.");

    const query = clean(req.query.q).slice(0, 80);
    const page = Math.min(200, Math.max(1, Number.parseInt(req.query.page, 10) || 1));
    let publicBooks = { count: 0, books: [], nextPage: null, previousPage: null };
    let apiError = "";
    let openLibraryBooks = [];
    let openLibraryError = "";
    const results = await Promise.allSettled([
      fetchPublicBooks(query, page),
      fetchOpenLibraryBooks(query)
    ]);
    if (results[0].status === "fulfilled") publicBooks = results[0].value;
    else {
      console.error("GUTENDEX SEARCH:", results[0].reason?.message);
      apiError = "The free public-domain catalogue is temporarily unavailable. Your school's uploaded books are still available below.";
    }
    if (results[1].status === "fulfilled") openLibraryBooks = results[1].value;
    else {
      console.error("OPEN LIBRARY SEARCH:", results[1].reason?.message);
      openLibraryError = "Open Library search is temporarily unavailable.";
    }
    return res.render("portal/digital-library", {
      title: "Digital Library — Eduvera",
      user: req.user,
      school,
      isParent: req.user.role === "parent",
      studentId: String(portal.student._id),
      query,
      page,
      schoolBooks,
      publicBooks,
      openLibraryBooks,
      openLibraryError,
      apiError
    });
  } catch (error) {
    console.error("DIGITAL LIBRARY PAGE:", error);
    return res.status(500).send("Unable to load the digital library.");
  }
};

router.get("/admin/library/digital", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    const books = await DigitalBook.find({ school: req.user.school, status: "active" })
      .sort({ createdAt: -1 }).lean();
    return res.render("admin/library/digital", {
      title: "Digital Library — Eduvera",
      user: req.user,
      school: req.school,
      books,
      notice: clean(req.query.notice)
    });
  } catch (error) {
    console.error("DIGITAL LIBRARY ADMIN:", error);
    return res.status(500).send("Unable to load digital library management.");
  }
});

router.post("/admin/library/digital", protect, requireRole("school_admin"), loadSchool, (req, res, next) => {
  upload.fields([{ name: "bookFile", maxCount: 1 }, { name: "coverImage", maxCount: 1 }])(req, res, (error) => {
    if (error) return res.status(400).send(error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE"
      ? "The PDF must be 20 MB or smaller and the cover image must be 3 MB or smaller."
      : error.message);
    return next();
  });
}, async (req, res) => {
  let fileId = null;
  let coverFileId = null;
  try {
    const title = clean(req.body.title);
    const author = clean(req.body.author);
    const bookFile = req.files?.bookFile?.[0];
    const coverImage = req.files?.coverImage?.[0];
    if (!title || !author || !bookFile) return res.status(400).send("Book title, author and a PDF file are required.");
    if (bookFile.buffer.length < 5 || bookFile.buffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
      return res.status(400).send("The uploaded file does not appear to be a valid PDF.");
    }
    if (coverImage) {
      const b = coverImage.buffer;
      const validJpeg = b[0] === 255 && b[1] === 216 && b[2] === 255;
      const validPng = b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      const validWebp = b.length > 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP";
      if (!validJpeg && !validPng && !validWebp) return res.status(400).send("The cover file is not a valid JPG, PNG or WebP image.");
    }
    if (title.length > 180 || author.length > 120) return res.status(400).send("Book title or author is too long.");
    if (coverImage && coverImage.size > MAX_COVER_BYTES) return res.status(400).send("Cover image must be 3 MB or smaller.");

    fileId = await saveBuffer(bookFile, req.user.school, "book");
    if (coverImage) coverFileId = await saveBuffer(coverImage, req.user.school, "cover");
    await DigitalBook.create({
      school: req.user.school,
      title,
      author,
      category: clean(req.body.category).slice(0, 80) || "General",
      description: clean(req.body.description).slice(0, 1200),
      fileId,
      fileName: path.basename(bookFile.originalname).replace(/[\r\n"]/g, ""),
      fileSize: bookFile.size,
      coverFileId,
      coverMimeType: coverImage?.mimetype || "",
      uploadedBy: req.user._id
    });
    return res.redirect("/admin/library/digital?notice=" + encodeURIComponent("Digital book uploaded successfully."));
  } catch (error) {
    await deleteFile(fileId);
    await deleteFile(coverFileId);
    console.error("DIGITAL BOOK UPLOAD:", error);
    return res.status(500).send("Unable to save this digital book.");
  }
});

router.post("/admin/library/digital/:id/delete", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    if (!validId(req.params.id)) return res.status(400).send("Invalid digital book.");
    const book = await DigitalBook.findOneAndDelete({ _id: req.params.id, school: req.user.school });
    if (!book) return res.status(404).send("Digital book not found.");
    await Promise.all([deleteFile(book.fileId), deleteFile(book.coverFileId)]);
    return res.redirect("/admin/library/digital?notice=" + encodeURIComponent("Digital book and its stored files were deleted."));
  } catch (error) {
    console.error("DIGITAL BOOK DELETE:", error);
    return res.status(500).send("Unable to delete this digital book.");
  }
});


router.get("/admin/library/digital/files/:id", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    if (!validId(req.params.id)) return res.status(404).send("Book not found.");
    const book = await DigitalBook.findOne({ _id: req.params.id, school: req.user.school, status: "active" }).select("fileId fileSize").lean();
    if (!book) return res.status(404).send("Book not found.");
    res.set({ "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="digital-book.pdf"', "Content-Length": String(book.fileSize), "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" });
    const stream = bucket().openDownloadStream(book.fileId);
    stream.on("error", (error) => { console.error("ADMIN DIGITAL BOOK PREVIEW:", error); if (!res.headersSent) res.status(404).send("Book file not found."); else res.destroy(error); });
    stream.pipe(res);
  } catch (error) { console.error("ADMIN DIGITAL BOOK PREVIEW:", error); if (!res.headersSent) res.status(500).send("Unable to open this book."); else res.destroy(error); }
});

router.get("/admin/library/digital/covers/:id", protect, requireRole("school_admin"), loadSchool, async (req, res) => {
  try {
    if (!validId(req.params.id)) return res.status(404).end();
    const book = await DigitalBook.findOne({ _id: req.params.id, school: req.user.school, status: "active", coverFileId: { $ne: null } }).select("coverFileId coverMimeType").lean();
    if (!book) return res.status(404).end();
    res.set({ "Content-Type": book.coverMimeType || "image/jpeg", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=3600" });
    const stream = bucket().openDownloadStream(book.coverFileId);
    stream.on("error", () => { if (!res.headersSent) res.status(404).end(); else res.destroy(); });
    stream.pipe(res);
  } catch (error) { console.error("ADMIN DIGITAL BOOK COVER:", error); if (!res.headersSent) res.status(500).end(); }
});

router.get(["/student/library", "/parent/library"], protect, requireRole("student", "parent"), async (req, res) => {
  if (req.user.mustChangePassword) return res.redirect("/account/password?required=1");
  return portalPage(req, res);
});

router.get(["/student/library/files/:id", "/parent/library/files/:id"], protect, requireRole("student", "parent"), async (req, res) => {
  try {
    if (req.user.mustChangePassword) return res.redirect("/account/password?required=1");
    const portal = await resolvePortalStudent(req);
    if (portal.error) return res.status(403).send(portal.error);
    if (!validId(req.params.id)) return res.status(404).send("Book not found.");
    const book = await DigitalBook.findOne({
      _id: req.params.id,
      school: req.user.school,
      status: "active"
    }).select("fileId fileName fileSize").lean();
    if (!book) return res.status(404).send("Book not found.");
    res.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": 'inline; filename="digital-book.pdf"',
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store"
    });
    const stream = bucket().openDownloadStream(book.fileId);
    stream.on("error", (error) => {
      console.error("DIGITAL BOOK READ:", error);
      if (!res.headersSent) res.status(404).send("Book file not found.");
      else res.destroy(error);
    });
    stream.pipe(res);
  } catch (error) {
    console.error("DIGITAL BOOK READ:", error);
    if (!res.headersSent) return res.status(500).send("Unable to open this book.");
    return res.destroy(error);
  }
});

router.get(["/student/library/covers/:id", "/parent/library/covers/:id"], protect, requireRole("student", "parent"), async (req, res) => {
  try {
    if (req.user.mustChangePassword) return res.redirect("/account/password?required=1");
    const portal = await resolvePortalStudent(req);
    if (portal.error) return res.status(403).send(portal.error);
    if (!validId(req.params.id)) return res.status(404).end();
    const book = await DigitalBook.findOne({
      _id: req.params.id,
      school: req.user.school,
      status: "active",
      coverFileId: { $ne: null }
    }).select("coverFileId coverMimeType").lean();
    if (!book) return res.status(404).end();
    res.set({ "Content-Type": book.coverMimeType || "image/jpeg", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=3600" });
    const stream = bucket().openDownloadStream(book.coverFileId);
    stream.on("error", () => { if (!res.headersSent) res.status(404).end(); else res.destroy(); });
    stream.pipe(res);
  } catch (error) {
    console.error("DIGITAL BOOK COVER:", error);
    if (!res.headersSent) res.status(500).end();
  }
});

module.exports = router;
