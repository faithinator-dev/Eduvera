const mongoose = require("mongoose");

const weekDays = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];

const timetableEntrySchema = new mongoose.Schema(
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
    classSubject: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ClassSubject",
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
      index: true,
    },
    period: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "TimetablePeriod",
      required: true,
    },
    dayOfWeek: {
      type: String,
      enum: weekDays,
      required: true,
    },
    academicSession: {
      type: String,
      required: true,
      trim: true,
    },
    room: {
      type: String,
      trim: true,
      maxlength: 80,
      default: "",
    },
    roomKey: {
      type: String,
      trim: true,
      lowercase: true,
      default: "",
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
    },
  },
  { timestamps: true },
);

timetableEntrySchema.index(
  { school: 1, class: 1, academicSession: 1, dayOfWeek: 1, period: 1 },
  { unique: true },
);
timetableEntrySchema.index({
  school: 1,
  teacher: 1,
  academicSession: 1,
  dayOfWeek: 1,
  period: 1,
});
timetableEntrySchema.index({
  school: 1,
  roomKey: 1,
  academicSession: 1,
  dayOfWeek: 1,
  period: 1,
});

module.exports = mongoose.model("TimetableEntry", timetableEntrySchema);
