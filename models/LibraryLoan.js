const mongoose = require("mongoose");

const libraryLoanSchema = new mongoose.Schema({
  school: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
  student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true, index: true },
  book: { type: mongoose.Schema.Types.ObjectId, ref: "LibraryBook", required: true },
  copy: { type: mongoose.Schema.Types.ObjectId, ref: "LibraryCopy", required: true },
  borrowedAt: { type: Date, required: true, default: Date.now },
  dueAt: { type: Date, required: true },
  returnedAt: { type: Date, default: null },
  status: { type: String, enum: ["borrowed", "returned", "lost"], default: "borrowed", index: true },
  fineDailyRate: { type: Number, min: 0, default: 0 },
  fineAmount: { type: Number, min: 0, default: 0 },
  fineStatus: { type: String, enum: ["none", "pending", "paid", "waived"], default: "none" },
  finePaidAt: { type: Date, default: null },
  finePaidBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  fineWaiverReason: { type: String, trim: true, default: "" },
  fineWaivedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  notes: { type: String, trim: true, default: "" }
}, { timestamps: true });

libraryLoanSchema.index({ school: 1, copy: 1 }, {
  unique: true,
  partialFilterExpression: { status: "borrowed" }
});
libraryLoanSchema.index({ school: 1, student: 1, status: 1 });
libraryLoanSchema.index({ school: 1, dueAt: 1, status: 1 });

module.exports = mongoose.model("LibraryLoan", libraryLoanSchema);
