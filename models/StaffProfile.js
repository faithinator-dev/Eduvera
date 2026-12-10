const mongoose = require("mongoose");

const staffProfileSchema = new mongoose.Schema({
  school: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true, index: true },
  employeeId: { type: String, trim: true, uppercase: true, default: "" },
  department: { type: String, trim: true, required: true, maxlength: 80 },
  designation: { type: String, trim: true, required: true, maxlength: 80 },
  employmentType: { type: String, enum: ["full_time", "part_time", "contract"], default: "full_time" },
  hireDate: { type: Date, default: null },
  contractEndDate: { type: Date, default: null },
  notes: { type: String, trim: true, default: "", maxlength: 1000 }
}, { timestamps: true });

staffProfileSchema.index({ school: 1, employeeId: 1 }, { unique: true, partialFilterExpression: { employeeId: { $type: "string", $gt: "" } } });

module.exports = mongoose.model("StaffProfile", staffProfileSchema);
