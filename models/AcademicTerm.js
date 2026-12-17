const mongoose = require("mongoose");
const academicTermSchema = new mongoose.Schema({
  school: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
  session: { type: mongoose.Schema.Types.ObjectId, ref: "AcademicSession", required: true, index: true },
  name: { type: String, required: true, trim: true, enum: ["First Term", "Second Term", "Third Term"] },
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
  resumptionDate: { type: Date, default: null },
  status: { type: String, enum: ["planned", "active", "completed"], default: "planned", index: true },
  completedAt: { type: Date, default: null },
  completedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  completionNote: { type: String, trim: true, maxlength: 1000, default: "" },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }
}, { timestamps: true });
academicTermSchema.index({ school: 1, session: 1, name: 1 }, { unique: true });
academicTermSchema.pre("validate", function(next) {
  if (this.startDate && this.endDate && this.endDate <= this.startDate) this.invalidate("endDate", "Term end date must be after its start date.");
  if (this.resumptionDate && this.startDate && this.resumptionDate < this.startDate) this.invalidate("resumptionDate", "Resumption date cannot be before the term starts.");
  next();
});
module.exports = mongoose.model("AcademicTerm", academicTermSchema);
