const mongoose = require("mongoose");

const examinationSubjectSchema = new mongoose.Schema(
  {
    school: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    examination: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Examination",
      required: true,
      index: true,
    },
    class: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Class",
      required: true,
      index: true,
    },
    classSubject: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ClassSubject",
      required: true,
    },
    subject: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Subject",
      required: true,
    },
    teacher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    caMax: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
      default: 30,
    },
    examMax: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
      default: 70,
    },
    passMark: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
      default: 50,
    },
    senateResultsStatus: {
      type: String,
      enum: ["not_submitted", "pending", "approved", "rejected"],
      default: "not_submitted",
      index: true,
    },
    senateResultsSubmittedAt: { type: Date, default: null },
    senateResultsSubmittedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    senateResultsReviewedAt: { type: Date, default: null },
    senateResultsReviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    senateResultsReviewNote: { type: String, trim: true, maxlength: 1000, default: "" },
  },
  { timestamps: true },
);

examinationSubjectSchema.index(
  { school: 1, examination: 1, classSubject: 1 },
  { unique: true },
);
examinationSubjectSchema.index({ school: 1, teacher: 1, examination: 1 });

module.exports = mongoose.model("ExaminationSubject", examinationSubjectSchema);
