const mongoose = require("mongoose");
const hostelSchema = new mongoose.Schema({
  school: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 80 },
  code: { type: String, required: true, trim: true, uppercase: true, maxlength: 20 },
  gender: { type: String, enum: ["male", "female", "mixed"], required: true },
  description: { type: String, trim: true, maxlength: 500, default: "" },
  wardenName: { type: String, trim: true, default: "" },
  wardenPhone: { type: String, trim: true, default: "" },
  status: { type: String, enum: ["active", "inactive"], default: "active", index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }
}, { timestamps: true });
hostelSchema.index({ school: 1, code: 1 }, { unique: true });
module.exports = mongoose.model("Hostel", hostelSchema);
