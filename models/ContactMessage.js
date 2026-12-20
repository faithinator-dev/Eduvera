const mongoose = require("mongoose");

const contactMessageSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, lowercase: true, trim: true, maxlength: 160 },
  school: { type: String, trim: true, maxlength: 120, default: "" },
  topic: { type: String, required: true, enum: ["School registration", "Subscription and billing", "Product information", "Technical support", "Other enquiry"] },
  message: { type: String, required: true, trim: true, maxlength: 2000 }
}, { timestamps: true });

contactMessageSchema.index({ createdAt: -1 });

module.exports = mongoose.model("ContactMessage", contactMessageSchema);