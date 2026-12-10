const mongoose = require("mongoose");

const libraryCopySchema = new mongoose.Schema({
  school: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
  book: { type: mongoose.Schema.Types.ObjectId, ref: "LibraryBook", required: true, index: true },
  accessionNumber: { type: String, required: true, trim: true, uppercase: true },
  shelfLocation: { type: String, trim: true, default: "" },
  condition: { type: String, enum: ["good", "fair", "damaged"], default: "good" },
  status: { type: String, enum: ["available", "borrowed", "lost", "withdrawn"], default: "available", index: true },
  notes: { type: String, trim: true, default: "" }
}, { timestamps: true });

libraryCopySchema.index({ school: 1, accessionNumber: 1 }, { unique: true });
libraryCopySchema.index({ school: 1, book: 1, status: 1 });

module.exports = mongoose.model("LibraryCopy", libraryCopySchema);
