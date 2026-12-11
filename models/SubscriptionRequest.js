const mongoose = require("mongoose");

const subscriptionRequestSchema = new mongoose.Schema({
  school: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
  requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  contactName: { type: String, required: true, trim: true, maxlength: 120 },
  contactEmail: { type: String, required: true, trim: true, lowercase: true, maxlength: 160 },
  phone: { type: String, trim: true, maxlength: 40, default: "" },
  studentCount: { type: Number, min: 0, max: 100000, default: null },
  requirements: { type: String, trim: true, maxlength: 2000, default: "" },
  status: { type: String, enum: ["new", "contacted", "quoted", "accepted", "closed"], default: "new", index: true }
}, { timestamps: true });

subscriptionRequestSchema.index({ school: 1, createdAt: -1 });

module.exports = mongoose.model("SubscriptionRequest", subscriptionRequestSchema);
