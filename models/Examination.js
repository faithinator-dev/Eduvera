const mongoose = require("mongoose");

const examinationSchema = new mongoose.Schema(
  {
    school: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    class: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Class",
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    academicSession: {
      type: String,
      required: true,
      trim: true,
    },
    term: {
      type: String,
      required: true,
      trim: true,
      enum: ["First Term", "Second Term", "Third Term"],
    },
    assessmentType: {
      type: String,
      enum: ["continuous_assessment", "midterm", "terminal", "mock", "other"],
      default: "terminal",
    },
    startDate: {
      type: Date,
      default: null,
    },
    endDate: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      enum: ["draft", "open", "closed", "published"],
      default: "draft",
      index: true,
    },
    instructions: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
    },
    gradingScale: {
      type: [{
        grade: { type: String, required: true, trim: true },
        minScore: { type: Number, required: true, min: 0, max: 100 },
        remark: { type: String, required: true, trim: true },
      }],
      default: undefined,
    },
    studentRoster: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: "Student",
    }],
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    publishedAt: {
      type: Date,
      default: null,
    },
    publishedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    senateExamStatus: {
      type: String,
      enum: ["not_submitted", "pending", "approved", "rejected"],
      default: "not_submitted",
      index: true,
    },
    senateExamSubmittedAt: { type: Date, default: null },
    senateExamSubmittedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    senateExamReviewedAt: { type: Date, default: null },
    senateExamReviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    senateExamReviewNote: { type: String, trim: true, maxlength: 1000, default: "" },
    senateResultsStatus: {
      type: String,
      enum: ["not_submitted", "pending", "approved", "rejected"],
      default: "not_submitted",
      index: true,
    },
    senateResultsSubmittedAt: { type: Date, default: null },
    senateResultsReviewedAt: { type: Date, default: null },
    senateResultsReviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    senateResultsReviewNote: { type: String, trim: true, maxlength: 1000, default: "" },
  },
  { timestamps: true },
);

examinationSchema.index(
  { school: 1, class: 1, academicSession: 1, term: 1, name: 1 },
  { unique: true },
);
examinationSchema.index({ school: 1, academicSession: 1, term: 1, status: 1 });

module.exports = mongoose.model("Examination", examinationSchema);
