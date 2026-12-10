const mongoose = require("mongoose");

const staffLeaveSchema = new mongoose.Schema({
  school: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  leaveType: { type: String, enum: ["annual", "sick", "maternity", "paternity", "compassionate", "study", "unpaid", "other"], required: true },
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
  reason: { type: String, trim: true, required: true, maxlength: 1000 },
  status: { type: String, enum: ["pending", "approved", "rejected", "cancelled"], default: "pending", index: true },
  decisionNote: { type: String, trim: true, default: "", maxlength: 500 },
  decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  decidedAt: { type: Date, default: null }
}, { timestamps: true });

staffLeaveSchema.index({ school: 1, user: 1, startDate: 1 });
staffLeaveSchema.index({ school: 1, status: 1, startDate: 1 });

module.exports = mongoose.model("StaffLeave", staffLeaveSchema);
