const mongoose = require("mongoose");
const hostelAllocationSchema = new mongoose.Schema({
  school: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
  student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true, index: true },
  hostel: { type: mongoose.Schema.Types.ObjectId, ref: "Hostel", required: true },
  room: { type: mongoose.Schema.Types.ObjectId, ref: "HostelRoom", required: true },
  bedNumber: { type: String, required: true, trim: true, uppercase: true },
  academicSession: { type: String, required: true, trim: true },
  checkInDate: { type: Date, required: true, default: Date.now },
  expectedCheckoutDate: { type: Date, default: null },
  actualCheckoutDate: { type: Date, default: null },
  status: { type: String, enum: ["active", "checked_out"], default: "active", index: true },
  notes: { type: String, trim: true, maxlength: 500, default: "" },
  allocatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  checkedOutBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }
}, { timestamps: true });
hostelAllocationSchema.index({ school: 1, student: 1, status: 1 });
hostelAllocationSchema.index({ school: 1, room: 1, bedNumber: 1, status: 1 }, { unique: true, partialFilterExpression: { status: "active" } });
module.exports = mongoose.model("HostelAllocation", hostelAllocationSchema);
