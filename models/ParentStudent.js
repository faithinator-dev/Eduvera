const mongoose = require("mongoose");

const parentStudentSchema = new mongoose.Schema(
  {
    school: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    parent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Student",
      required: true,
      index: true,
    },
    relationship: {
      type: String,
      trim: true,
      maxlength: 60,
      default: "Parent / guardian",
    },
    status: {
      type: String,
      enum: ["active", "revoked"],
      default: "active",
      index: true,
    },
    grantedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    revokedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);

parentStudentSchema.index(
  { school: 1, parent: 1, student: 1 },
  { unique: true },
);
parentStudentSchema.index({ school: 1, parent: 1, status: 1 });

module.exports = mongoose.model("ParentStudent", parentStudentSchema);
