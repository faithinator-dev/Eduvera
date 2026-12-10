const mongoose = require("mongoose");

const notificationSchema = new mongoose.Schema(
  {
    school: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    type: {
      type: String,
      enum: ["announcement", "message", "account", "system"],
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    body: { type: String, required: true, trim: true, maxlength: 12000 },
    link: { type: String, trim: true, maxlength: 500, default: "" },
    announcement: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Announcement",
      default: null,
    },
    thread: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "CommunicationThread",
      default: null,
    },
    isRead: { type: Boolean, default: false, index: true },
    readAt: { type: Date, default: null },
    expiresAt: { type: Date, default: null },
  },
  { timestamps: true },
);

notificationSchema.index({ school: 1, recipient: 1, createdAt: -1 });
notificationSchema.index({ school: 1, recipient: 1, isRead: 1 });

module.exports = mongoose.model("Notification", notificationSchema);
