const mongoose = require("mongoose");

const librarySettingSchema = new mongoose.Schema({
  school: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, unique: true },
  maxActiveLoans: { type: Number, min: 1, max: 10, default: 3 },
  defaultLoanDays: { type: Number, min: 1, max: 90, default: 14 },
  dailyFineAmount: { type: Number, min: 0, max: 100000, default: 100 }
}, { timestamps: true });

module.exports = mongoose.model("LibrarySetting", librarySettingSchema);
