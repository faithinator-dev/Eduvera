const mongoose = require("mongoose");

const blogCommentSchema = new mongoose.Schema({
  postSlug: { type: String, required: true, trim: true, index: true, maxlength: 120 },
  name: { type: String, required: true, trim: true, maxlength: 70 },
  body: { type: String, required: true, trim: true, maxlength: 1500 },
  status: { type: String, enum: ["published", "hidden"], default: "published", index: true }
}, { timestamps: true });

blogCommentSchema.index({ postSlug: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model("BlogComment", blogCommentSchema);