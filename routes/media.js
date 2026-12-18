const express = require("express");
const multer = require("multer");
const sharp = require("sharp");
const mongoose = require("mongoose");
const { protect, requireRole } = require("../middleware/auth");
const School = require("../models/School");
const Student = require("../models/Student");
const User = require("../models/User");
const ImageAsset = require("../models/ImageAsset");

const router = express.Router();
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const SCHOOL_LOGO_MAX_BYTES = 300 * 1024;
const PERSON_MAX_BYTES = 200 * 1024;
const DEFAULT_SCHOOL_QUOTA = 25 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 5, parts: 8 },
  fileFilter: (req, file, cb) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      return cb(new Error("Choose a JPG, PNG or WebP image."));
    }
    cb(null, true);
  },
});

const asyncUpload = (req, res, next) => upload.single("image")(req, res, (error) => {
  if (error) return res.status(400).json({ error: error.code === "LIMIT_FILE_SIZE" ? "Image must be 5 MB or smaller before processing." : error.message });
  next();
});

function getCurrentAssetId(value) {
  const match = String(value || "").match(/^\/media\/([a-f\d]{24})$/i);
  return match ? match[1] : null;
}

async function resolveOwner(req) {
  const { type, id } = req.params;
  if (!mongoose.isValidObjectId(id)) return null;
  if (type === "school" && String(req.user.school) === String(id)) {
    const school = await School.findById(id);
    return school ? { doc: school, field: "logo", ownerType: "school" } : null;
  }
  if (type === "student") {
    const student = await Student.findOne({ _id: id, school: req.user.school });
    return student ? { doc: student, field: "photo", ownerType: "student" } : null;
  }
  if (type === "user") {
    const person = await User.findOne({
      _id: id, school: req.user.school,
      role: { $in: ["school_admin", "teacher", "staff"] },
    });
    return person ? { doc: person, field: "avatar", ownerType: "user" } : null;
  }
  return null;
}

router.post("/admin/media/:type/:id", protect, requireRole("school_admin"), asyncUpload, async (req, res) => {
  let reservedBytes = 0;
  let createdAsset = null;
  try {
    if (!req.file) return res.status(400).json({ error: "Choose an image to upload." });
    const owner = await resolveOwner(req);
    if (!owner) return res.status(404).json({ error: "The image destination was not found in your school." });

    const metadata = await sharp(req.file.buffer, { limitInputPixels: 20_000_000 }).metadata();
    if (!["jpeg", "png", "webp"].includes(metadata.format)) {
      return res.status(400).json({ error: "The uploaded file is not a supported image." });
    }

    const maxBytes = owner.ownerType === "school" ? SCHOOL_LOGO_MAX_BYTES : PERSON_MAX_BYTES;
    let quality = 82;
    let output;
    do {
      output = await sharp(req.file.buffer, { limitInputPixels: 20_000_000 })
        .rotate()
        .resize(owner.ownerType === "school"
          ? { width: 900, height: 600, fit: "inside", withoutEnlargement: true }
          : { width: 640, height: 640, fit: "cover", position: "attention", withoutEnlargement: true })
        .webp({ quality, effort: 5 })
        .toBuffer();
      quality -= 8;
    } while (output.length > maxBytes && quality >= 42);

    if (output.length > maxBytes) {
      return res.status(413).json({ error: "This image cannot be compressed below the allowed size. Choose a smaller image." });
    }

    const school = await School.findById(req.user.school).select("imageStorage");
    if (!school) return res.status(404).json({ error: "School not found." });
    const quota = Number(school.imageStorage?.quotaBytes) || DEFAULT_SCHOOL_QUOTA;

    const reservation = await School.updateOne(
      {
        _id: req.user.school,
        $expr: { $lte: [
          { $add: [{ $ifNull: ["$imageStorage.usedBytes", 0] }, output.length] },
          { $ifNull: ["$imageStorage.quotaBytes", DEFAULT_SCHOOL_QUOTA] },
        ] },
      },
      { $inc: { "imageStorage.usedBytes": output.length } },
    );
    if (!reservation.modifiedCount) {
      return res.status(413).json({ error: "Your school's image storage is full. Remove unused images or contact Eduvera support." });
    }
    reservedBytes = output.length;

    createdAsset = await ImageAsset.create({
      school: req.user.school,
      ownerType: owner.ownerType,
      ownerId: owner.doc._id,
      mimeType: "image/webp",
      base64Data: output.toString("base64"),
      byteSize: output.length,
      width: (await sharp(output).metadata()).width,
      height: (await sharp(output).metadata()).height,
    });

    const oldAssetId = getCurrentAssetId(owner.doc[owner.field]);
    owner.doc[owner.field] = "/media/" + createdAsset._id;
    await owner.doc.save();

    if (oldAssetId && oldAssetId !== String(createdAsset._id)) {
      const oldAsset = await ImageAsset.findOneAndDelete({ _id: oldAssetId, school: req.user.school });
      if (oldAsset) {
        await School.updateOne({ _id: req.user.school }, { $inc: { "imageStorage.usedBytes": -oldAsset.byteSize } });
      }
    }

    const updatedSchool = await School.findById(req.user.school).select("imageStorage");
    return res.json({
      success: true,
      url: "/media/" + createdAsset._id,
      byteSize: createdAsset.byteSize,
      usedBytes: Math.max(0, Number(updatedSchool?.imageStorage?.usedBytes) || 0),
      quotaBytes: Number(updatedSchool?.imageStorage?.quotaBytes) || quota,
    });
  } catch (error) {
    if (createdAsset) await ImageAsset.deleteOne({ _id: createdAsset._id }).catch(() => {});
    if (reservedBytes) await School.updateOne({ _id: req.user.school }, { $inc: { "imageStorage.usedBytes": -reservedBytes } }).catch(() => {});
    console.error("IMAGE UPLOAD ERROR:", error?.name || "Error");
    return res.status(500).json({ error: "Unable to process this image right now." });
  }
});

router.delete("/admin/media/:type/:id", protect, requireRole("school_admin"), async (req, res) => {
  try {
    const owner = await resolveOwner(req);
    if (!owner) return res.status(404).json({ error: "The image destination was not found." });
    const assetId = getCurrentAssetId(owner.doc[owner.field]);
    owner.doc[owner.field] = "";
    await owner.doc.save();
    if (assetId) {
      const asset = await ImageAsset.findOneAndDelete({ _id: assetId, school: req.user.school });
      if (asset) await School.updateOne({ _id: req.user.school }, { $inc: { "imageStorage.usedBytes": -asset.byteSize } });
    }
    return res.json({ success: true });
  } catch (error) {
    console.error("IMAGE DELETE ERROR:", error?.name || "Error");
    return res.status(500).json({ error: "Unable to remove this image." });
  }
});

router.get("/media/:id", protect, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.sendStatus(404);
    const asset = await ImageAsset.findOne({ _id: req.params.id, school: req.user.school })
      .select("+base64Data");
    if (!asset) return res.sendStatus(404);

    // Student portraits are restricted to school administrators and teaching/staff accounts.
    if (asset.ownerType === "student" && !["school_admin", "teacher", "staff"].includes(req.user.role)) {
      return res.sendStatus(404);
    }

    res.set({
      "Content-Type": "image/webp",
      "Content-Length": String(asset.byteSize),
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
    });
    return res.send(Buffer.from(asset.base64Data, "base64"));
  } catch (error) {
    console.error("IMAGE DELIVERY ERROR:", error?.name || "Error");
    return res.sendStatus(404);
  }
});

module.exports = router;
