const mongoose = require("mongoose");
const studentPromotionSchema = new mongoose.Schema({
  school: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
  student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true, index: true },
  fromClass: { type: mongoose.Schema.Types.ObjectId, ref: "Class", default: null },
  toClass: { type: mongoose.Schema.Types.ObjectId, ref: "Class", required: true },
  fromClassName: { type: String, default: "" },
  toClassName: { type: String, required: true },
  fromSession: { type: String, required: true },
  toSession: { type: String, required: true },
  previousStatus: { type: String, required: true },
  promotedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  promotedAt: { type: Date, default: Date.now },
  note: { type: String, trim: true, maxlength: 500, default: "" }
}, { timestamps: true });
studentPromotionSchema.index({ school: 1, student: 1, fromSession: 1, toSession: 1 }, { unique: true });
module.exports = mongoose.model("StudentPromotion", studentPromotionSchema);
