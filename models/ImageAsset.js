const mongoose = require("mongoose");

const imageAssetSchema = new mongoose.Schema({
  school: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
  ownerType: { type: String, enum: ["school", "student", "user"], required: true },
  ownerId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  mimeType: { type: String, enum: ["image/webp"], default: "image/webp", required: true },
  base64Data: { type: String, required: true, select: false },
  byteSize: { type: Number, required: true, min: 1 },
  width: { type: Number, required: true, min: 1 },
  height: { type: Number, required: true, min: 1 },
}, { timestamps: true });

imageAssetSchema.index({ school: 1, ownerType: 1, ownerId: 1 });

module.exports = mongoose.model("ImageAsset", imageAssetSchema);
