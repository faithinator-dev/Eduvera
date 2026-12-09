const mongoose = require("mongoose");

const attendanceStatuses = ["present", "absent", "late", "excused"];

const attendanceHistorySchema = new mongoose.Schema(
  {
    previousStatus: {
      type: String,
      enum: attendanceStatuses,
      default: null,
    },
    newStatus: {
      type: String,
      enum: attendanceStatuses,
      required: true,
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
    },
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    changedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true },
);

const attendanceRecordSchema = new mongoose.Schema(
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
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Student",
      required: true,
      index: true,
    },
    date: {
      type: Date,
      required: true,
      index: true,
    },
    academicSession: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: attendanceStatuses,
      required: true,
      index: true,
    },
    markedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    history: {
      type: [attendanceHistorySchema],
      default: [],
    },
  },
  { timestamps: true },
);

attendanceRecordSchema.index(
  { school: 1, class: 1, student: 1, date: 1 },
  { unique: true },
);

attendanceRecordSchema.index({ school: 1, date: 1, status: 1 });
attendanceRecordSchema.index({ school: 1, student: 1, date: -1 });

module.exports = mongoose.model("AttendanceRecord", attendanceRecordSchema);
