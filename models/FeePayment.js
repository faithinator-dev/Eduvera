const mongoose = require("mongoose");

const feePaymentSchema = new mongoose.Schema(
  {
    school: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    invoice: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeeInvoice",
      required: true,
      index: true,
    },
    paymentNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Student",
      required: true,
      index: true,
    },
    class: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Class",
      required: true,
    },
    className: { type: String, required: true, trim: true },
    academicSession: { type: String, required: true, trim: true },
    term: {
      type: String,
      required: true,
      enum: ["First Term", "Second Term", "Third Term"],
    },
    amount: { type: Number, required: true, min: 0.01 },
    invoiceTotal: { type: Number, required: true, min: 0 },
    paidAfter: { type: Number, required: true, min: 0 },
    balanceAfter: { type: Number, required: true, min: 0 },
    currency: { type: String, trim: true, uppercase: true, default: "NGN" },
    method: {
      type: String,
      required: true,
      enum: ["cash", "bank_transfer", "pos", "cheque", "other"],
    },
    transactionReference: { type: String, trim: true, maxlength: 120, default: "" },
    paymentDate: { type: Date, required: true },
    note: { type: String, trim: true, maxlength: 500, default: "" },
    receivedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    recordedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

feePaymentSchema.index({ school: 1, paymentNumber: 1 }, { unique: true });
feePaymentSchema.index({ school: 1, paymentDate: -1 });
feePaymentSchema.index({ school: 1, method: 1, paymentDate: -1 });

module.exports = mongoose.model("FeePayment", feePaymentSchema);
