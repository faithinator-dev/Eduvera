const mongoose = require("mongoose");

const moneyLineSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  amount: { type: Number, required: true, min: 0, max: 100000000 }
}, { _id: false });

const staffSalarySchema = new mongoose.Schema({
  school: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  baseSalary: { type: Number, required: true, min: 0, max: 100000000 },
  allowances: { type: [moneyLineSchema], default: [] },
  deductions: { type: [moneyLineSchema], default: [] },
  notes: { type: String, trim: true, maxlength: 500, default: "" },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }
}, { timestamps: true });

staffSalarySchema.index({ school: 1, user: 1 }, { unique: true });

module.exports = mongoose.model("StaffSalary", staffSalarySchema);
