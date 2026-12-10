const mongoose = require("mongoose");

const digitalBookSchema = new mongoose.Schema({
  school: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 180 },
  author: { type: String, required: true, trim: true, maxlength: 120 },
  category: { type: String, trim: true, default: "General", maxlength: 80 },
  description: { type: String, trim: true, default: "", maxlength: 1200 },
  fileId: { type: mongoose.Schema.Types.ObjectId, required: true },
  fileName: { type: String, required: true, trim: true },
  fileSize: { type: Number, required: true, min: 1 },
  coverFileId: { type: mongoose.Schema.Types.ObjectId, default: null },
  coverMimeType: { type: String, default: "" },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  status: { type: String, enum: ["active", "archived"], default: "active", index: true }
}, { timestamps: true });

digitalBookSchema.index({ school: 1, status: 1, title: 1 });

module.exports = mongoose.model("DigitalBook", digitalBookSchema);
