const mongoose = require("mongoose");

const admissionApplicationSchema = new mongoose.Schema({
  school: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
  trackingCode: { type: String, required: true, trim: true, uppercase: true },
  firstName: { type: String, required: true, trim: true, maxlength: 80 },
  middleName: { type: String, trim: true, default: "", maxlength: 80 },
  lastName: { type: String, required: true, trim: true, maxlength: 80 },
  dateOfBirth: { type: Date, required: true },
  gender: { type: String, enum: ["male", "female", "other"], required: true },
  requestedClass: { type: String, trim: true, maxlength: 100, default: "" },
  academicSession: { type: String, required: true, trim: true, maxlength: 30 },
  guardianName: { type: String, required: true, trim: true, maxlength: 160 },
  guardianPhone: { type: String, required: true, trim: true, maxlength: 40 },
  guardianEmail: { type: String, required: true, trim: true, lowercase: true, maxlength: 160 },
  relationship: { type: String, trim: true, maxlength: 60, default: "Parent / guardian" },
  previousSchool: { type: String, trim: true, maxlength: 160, default: "" },
  applicantNote: { type: String, trim: true, maxlength: 2000, default: "" },
  status: { type: String, enum: ["pending", "reviewing", "approved", "rejected"], default: "pending", index: true },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  reviewedAt: { type: Date, default: null },
  decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  decidedAt: { type: Date, default: null },
  decisionNote: { type: String, trim: true, maxlength: 1000, default: "" },
  student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", default: null },
  admissionNumber: { type: String, trim: true, default: "" }
}, { timestamps: true });

admissionApplicationSchema.index({ school: 1, trackingCode: 1 }, { unique: true });
admissionApplicationSchema.index({ school: 1, guardianEmail: 1, createdAt: -1 });
admissionApplicationSchema.index({ school: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model("AdmissionApplication", admissionApplicationSchema);
