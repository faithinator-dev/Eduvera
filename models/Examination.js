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
  },
  { timestamps: true },
);

examinationSchema.index(
  { school: 1, class: 1, academicSession: 1, term: 1, name: 1 },
  { unique: true },
);
examinationSchema.index({ school: 1, academicSession: 1, term: 1, status: 1 });

module.exports = mongoose.model("Examination", examinationSchema);
