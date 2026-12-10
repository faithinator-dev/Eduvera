const mongoose = require("mongoose");

const resultChangeSchema = new mongoose.Schema(
  {
    previousCaScore: { type: Number, min: 0, default: null },
    previousExamScore: { type: Number, min: 0, default: null },
    newCaScore: { type: Number, min: 0, required: true },
    newExamScore: { type: Number, min: 0, required: true },
    reason: { type: String, trim: true, maxlength: 500, default: "" },
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    changedAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

const assessmentResultSchema = new mongoose.Schema(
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
    examinationSubject: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ExaminationSubject",
      required: true,
      index: true,
    },
    class: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Class",
      required: true,
      index: true,
    },
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Student",
      required: true,
      index: true,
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
    },
    caScore: { type: Number, required: true, min: 0, max: 100 },
    examScore: { type: Number, required: true, min: 0, max: 100 },
    totalScore: { type: Number, required: true, min: 0, max: 100 },
    maxScore: { type: Number, required: true, min: 1, max: 100 },
    percentage: { type: Number, required: true, min: 0, max: 100 },
    grade: { type: String, required: true, trim: true, maxlength: 5 },
    remark: { type: String, trim: true, maxlength: 100, default: "" },
    enteredBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    history: { type: [resultChangeSchema], default: [] },
  },
  { timestamps: true },
);

assessmentResultSchema.index(
  { school: 1, examination: 1, examinationSubject: 1, student: 1 },
  { unique: true },
);
assessmentResultSchema.index({ school: 1, student: 1, examination: 1 });

module.exports = mongoose.model("AssessmentResult", assessmentResultSchema);
