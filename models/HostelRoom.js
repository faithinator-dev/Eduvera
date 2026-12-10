const mongoose = require("mongoose");
const hostelRoomSchema = new mongoose.Schema({
  school: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
  hostel: { type: mongoose.Schema.Types.ObjectId, ref: "Hostel", required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 30 },
  capacity: { type: Number, required: true, min: 1, max: 100 },
  floor: { type: String, trim: true, default: "" },
  status: { type: String, enum: ["active", "inactive"], default: "active", index: true }
}, { timestamps: true });
hostelRoomSchema.index({ school: 1, hostel: 1, name: 1 }, { unique: true });
module.exports = mongoose.model("HostelRoom", hostelRoomSchema);
