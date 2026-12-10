const mongoose = require("mongoose");
const stopSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  pickupTime: { type: String, trim: true, default: "" },
  dropoffTime: { type: String, trim: true, default: "" },
  order: { type: Number, required: true }
}, { _id: true });
const transportRouteSchema = new mongoose.Schema({
  school: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 100 },
  code: { type: String, required: true, trim: true, uppercase: true, maxlength: 20 },
  bus: { type: mongoose.Schema.Types.ObjectId, ref: "TransportBus", required: true },
  direction: { type: String, enum: ["two_way", "morning_only", "afternoon_only"], default: "two_way" },
  stops: { type: [stopSchema], validate: v => v.length >= 1 },
  feePerSession: { type: Number, min: 0, default: 0 },
  academicSession: { type: String, required: true, trim: true },
  status: { type: String, enum: ["active", "inactive"], default: "active", index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }
}, { timestamps: true });
transportRouteSchema.index({ school: 1, code: 1 }, { unique: true });
transportRouteSchema.index({ school: 1, bus: 1, status: 1 }, { unique: true, partialFilterExpression: { status: "active" } });
module.exports = mongoose.model("TransportRoute", transportRouteSchema);
