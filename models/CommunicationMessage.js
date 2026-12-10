const mongoose = require("mongoose");

const readEntrySchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    readAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const communicationMessageSchema = new mongoose.Schema(
  {
    school: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    thread: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "CommunicationThread",
      required: true,
      index: true,
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    body: { type: String, required: true, trim: true, maxlength: 8000 },
    readBy: { type: [readEntrySchema], default: [] },
  },
  { timestamps: true },
);

communicationMessageSchema.index({ school: 1, thread: 1, createdAt: 1 });

module.exports = mongoose.model("CommunicationMessage", communicationMessageSchema);
