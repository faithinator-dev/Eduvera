const mongoose = require("mongoose");
const transportAllocationSchema = new mongoose.Schema({
  school: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
  student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true, index: true },
  route: { type: mongoose.Schema.Types.ObjectId, ref: "TransportRoute", required: true },
  bus: { type: mongoose.Schema.Types.ObjectId, ref: "TransportBus", required: true },
  pickupStop: { type: String, required: true, trim: true },
  dropoffStop: { type: String, required: true, trim: true },
  academicSession: { type: String, required: true, trim: true },
  status: { type: String, enum: ["active", "cancelled"], default: "active", index: true },
  allocatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  cancelledAt: { type: Date, default: null },
  notes: { type: String, trim: true, maxlength: 500, default: "" }
}, { timestamps: true });
transportAllocationSchema.index({ school: 1, student: 1, status: 1 }, { unique: true, partialFilterExpression: { status: "active" } });
module.exports = mongoose.model("TransportAllocation", transportAllocationSchema);
