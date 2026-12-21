const mongoose = require("mongoose");

const payrollEntrySchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  employeeName: { type: String, required: true },
  role: { type: String, enum: ["teacher", "sub_teacher", "bursar", "librarian", "staff"], required: true },
  employeeId: { type: String, default: "" },
  department: { type: String, default: "" },
  designation: { type: String, default: "" },
  baseSalary: { type: Number, required: true, min: 0 },
  allowances: [{ name: String, amount: { type: Number, min: 0 } }],
  deductions: [{ name: String, amount: { type: Number, min: 0 } }],
  grossPay: { type: Number, required: true, min: 0 },
  totalDeductions: { type: Number, required: true, min: 0 },
  netPay: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ["pending", "paid"], default: "pending" },
  paidAt: Date,
  paidBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  paymentMethod: { type: String, enum: ["bank_transfer", "cash", "cheque", "other"] },
  paymentReference: { type: String, trim: true, maxlength: 100, default: "" }
}, { _id: true });

const payrollRunSchema = new mongoose.Schema({
  school: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
  year: { type: Number, required: true, min: 2000, max: 2200 },
  month: { type: Number, required: true, min: 1, max: 12 },
  periodLabel: { type: String, required: true },
  currency: { type: String, enum: ["NGN"], default: "NGN" },
  entries: { type: [payrollEntrySchema], default: [] },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  finalizedAt: { type: Date, default: Date.now }
}, { timestamps: true });

payrollRunSchema.index({ school: 1, year: 1, month: 1 }, { unique: true });

module.exports = mongoose.model("PayrollRun", payrollRunSchema);
