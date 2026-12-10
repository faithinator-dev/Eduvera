const mongoose = require("mongoose");

const announcementSchema = new mongoose.Schema(
  {
    school: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    body: { type: String, required: true, trim: true, maxlength: 12000 },
    category: {
      type: String,
      enum: ["general", "academic", "attendance", "finance", "event", "urgent"],
      default: "general",
      index: true,
    },
    priority: {
      type: String,
      enum: ["normal", "important", "urgent"],
      default: "normal",
    },
    audienceRoles: {
      type: [{
        type: String,
        enum: ["school_admin", "teacher", "student", "parent"],
      }],
      required: true,
    },
    classes: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: "Class",
    }],
    status: {
      type: String,
      enum: ["draft", "published", "archived"],
      default: "draft",
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    publishedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    publishedAt: { type: Date, default: null },
    expiresAt: { type: Date, default: null },
    recipientCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

announcementSchema.index({ school: 1, status: 1, publishedAt: -1 });
announcementSchema.index({ school: 1, classes: 1, audienceRoles: 1 });

module.exports = mongoose.model("Announcement", announcementSchema);
