const mongoose = require("mongoose");

const subscriptionPaymentSchema = new mongoose.Schema({
  school: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
  reference: { type: String, required: true, trim: true, unique: true },
  provider: { type: String, enum: ["paystack"], default: "paystack" },
  plan: { type: String, enum: ["starter", "growth", "professional", "custom"], required: true },
  billingInterval: { type: String, enum: ["monthly", "annual"], required: true },
  amount: { type: Number, required: true, min: 1 },
  currency: { type: String, enum: ["NGN"], default: "NGN" },
  status: { type: String, enum: ["success", "failed"], required: true },
  paidAt: { type: Date, default: null },
  channel: { type: String, default: "" },
  gatewayTransactionId: { type: String, default: "" },
  gatewayData: { type: mongoose.Schema.Types.Mixed, default: undefined }
}, { timestamps: true });

subscriptionPaymentSchema.index({ school: 1, createdAt: -1 });

module.exports = mongoose.model("SubscriptionPayment", subscriptionPaymentSchema);
