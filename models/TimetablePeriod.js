const mongoose = require("mongoose");

const timetablePeriodSchema = new mongoose.Schema(
  {
    school: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
    startTime: {
      type: String,
      required: true,
      match: /^([01]\d|2[0-3]):[0-5]\d$/,
    },
    endTime: {
      type: String,
      required: true,
      match: /^([01]\d|2[0-3]):[0-5]\d$/,
    },
    startMinutes: {
      type: Number,
      required: true,
      min: 0,
      max: 1439,
    },
    endMinutes: {
      type: Number,
      required: true,
      min: 1,
      max: 1440,
    },
    sortOrder: {
      type: Number,
      required: true,
      min: 1,
      default: 1,
    },
    isBreak: {
      type: Boolean,
      default: false,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  { timestamps: true },
);

timetablePeriodSchema.index({ school: 1, name: 1 }, { unique: true });
timetablePeriodSchema.index({ school: 1, sortOrder: 1 }, { unique: true });

module.exports = mongoose.model("TimetablePeriod", timetablePeriodSchema);
