const mongoose = require("mongoose");
const academicSessionSchema = new mongoose.Schema({
  school: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 30 },
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
  status: { type: String, enum: ["planned", "active", "completed"], default: "planned", index: true },
  activatedAt: { type: Date, default: null },
  completedAt: { type: Date, default: null },
  completedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  closureNote: { type: String, trim: true, maxlength: 1000, default: "" },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }
}, { timestamps: true });
academicSessionSchema.index({ school: 1, name: 1 }, { unique: true });
academicSessionSchema.index({ school: 1, status: 1 });
academicSessionSchema.pre("validate", function(next) {
  if (this.startDate && this.endDate && this.endDate <= this.startDate) this.invalidate("endDate", "Session end date must be after its start date.");
  next();
});
module.exports = mongoose.model("AcademicSession", academicSessionSchema);
