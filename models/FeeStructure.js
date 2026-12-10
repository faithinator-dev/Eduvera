const mongoose = require("mongoose");

const feeItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 250, default: "" },
    amount: { type: Number, required: true, min: 0.01 },
  },
  { _id: true },
);

const feeStructureSchema = new mongoose.Schema(
  {
    school: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 500, default: "" },
    class: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Class",
      required: true,
      index: true,
    },
    className: { type: String, required: true, trim: true },
    academicSession: { type: String, required: true, trim: true },
    term: {
      type: String,
      required: true,
      enum: ["First Term", "Second Term", "Third Term"],
    },
    dueDate: { type: Date, required: true },
    items: {
      type: [feeItemSchema],
      validate: {
        validator: (items) => Array.isArray(items) && items.length > 0,
        message: "A fee structure must contain at least one fee item.",
      },
    },
    totalAmount: { type: Number, required: true, min: 0.01 },
    currency: { type: String, trim: true, uppercase: true, default: "NGN" },
    status: {
      type: String,
      enum: ["draft", "active", "archived"],
      default: "draft",
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    activatedAt: { type: Date, default: null },
    archivedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

feeStructureSchema.index({
  school: 1,
  academicSession: 1,
  term: 1,
  status: 1,
});
feeStructureSchema.index(
  { school: 1, class: 1, academicSession: 1, term: 1, name: 1 },
  { unique: true },
);

module.exports = mongoose.model("FeeStructure", feeStructureSchema);
