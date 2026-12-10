const mongoose = require("mongoose");
const transportBusSchema = new mongoose.Schema({
  school: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 80 },
  registrationNumber: { type: String, required: true, trim: true, uppercase: true, maxlength: 20 },
  capacity: { type: Number, required: true, min: 1, max: 100 },
  driverName: { type: String, trim: true, default: "" },
  driverPhone: { type: String, trim: true, default: "" },
  attendantName: { type: String, trim: true, default: "" },
  status: { type: String, enum: ["active", "inactive", "maintenance"], default: "active", index: true },
  notes: { type: String, trim: true, maxlength: 500, default: "" },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }
}, { timestamps: true });
transportBusSchema.index({ school: 1, registrationNumber: 1 }, { unique: true });
module.exports = mongoose.model("TransportBus", transportBusSchema);
