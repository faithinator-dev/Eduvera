const mongoose = require("mongoose");

const invoiceLineSchema = new mongoose.Schema(
  {
    sourceItemId: { type: mongoose.Schema.Types.ObjectId, default: null },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 250, default: "" },
    amount: { type: Number, required: true, min: 0.01 },
  },
  { _id: false },
);

const invoiceAdjustmentSchema = new mongoose.Schema(
  {
    previousDiscount: { type: Number, required: true, min: 0 },
    newDiscount: { type: Number, required: true, min: 0 },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    changedAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

const feeInvoiceSchema = new mongoose.Schema(
  {
    school: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    feeStructure: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeeStructure",
      required: true,
      index: true,
    },
    invoiceNumber: {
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
      index: true,
    },
    className: { type: String, required: true, trim: true },
    studentName: { type: String, required: true, trim: true },
    admissionNumber: { type: String, required: true, trim: true },
    feeName: { type: String, required: true, trim: true },
    academicSession: { type: String, required: true, trim: true },
    term: {
      type: String,
      required: true,
      enum: ["First Term", "Second Term", "Third Term"],
    },
    dueDate: { type: Date, required: true },
    currency: { type: String, trim: true, uppercase: true, default: "NGN" },
    items: {
      type: [invoiceLineSchema],
      validate: {
        validator: (items) => Array.isArray(items) && items.length > 0,
        message: "An invoice must contain at least one line item.",
      },
    },
    grossAmount: { type: Number, required: true, min: 0.01 },
    discountAmount: { type: Number, default: 0, min: 0 },
    discountReason: { type: String, trim: true, maxlength: 500, default: "" },
    netAmount: { type: Number, required: true, min: 0 },
    amountPaid: { type: Number, default: 0, min: 0 },
    balance: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ["issued", "partially_paid", "paid", "cancelled"],
      default: "issued",
      index: true,
    },
    issuedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    issuedAt: { type: Date, default: Date.now },
    adjustmentHistory: { type: [invoiceAdjustmentSchema], default: [] },
    cancelledAt: { type: Date, default: null },
    cancelledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    cancellationReason: { type: String, trim: true, maxlength: 500, default: "" },
  },
  { timestamps: true },
);

feeInvoiceSchema.index({ school: 1, invoiceNumber: 1 }, { unique: true });
feeInvoiceSchema.index(
  { school: 1, feeStructure: 1, student: 1 },
  { unique: true },
);
feeInvoiceSchema.index({ school: 1, student: 1, academicSession: 1, term: 1 });
feeInvoiceSchema.index({ school: 1, dueDate: 1, balance: 1 });

module.exports = mongoose.model("FeeInvoice", feeInvoiceSchema);
