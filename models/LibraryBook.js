const mongoose = require("mongoose");

const libraryBookSchema = new mongoose.Schema({
  school: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
  isbn: { type: String, trim: true, default: "" },
  title: { type: String, required: true, trim: true },
  author: { type: String, required: true, trim: true },
  publisher: { type: String, trim: true, default: "" },
  category: { type: String, trim: true, default: "General" },
  edition: { type: String, trim: true, default: "" },
  description: { type: String, trim: true, default: "" },
  status: { type: String, enum: ["active", "archived"], default: "active", index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }
}, { timestamps: true });

libraryBookSchema.index({ school: 1, isbn: 1 }, {
  unique: true,
  partialFilterExpression: { isbn: { $type: "string", $gt: "" } }
});
libraryBookSchema.index({ school: 1, title: 1, author: 1 });

module.exports = mongoose.model("LibraryBook", libraryBookSchema);
