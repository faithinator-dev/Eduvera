const mongoose = require("mongoose");

const schoolSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },

    phone: {
      type: String,
      trim: true,
    },

    address: {
      type: String,
      trim: true,
    },

    country: {
      type: String,
      default: "Nigeria",
      trim: true,
    },

    state: {
      type: String,
      trim: true,
    },

    logo: {
      type: String,
      default: "",
    },

    status: {
      type: String,
      enum: ["active", "suspended", "pending"],
      default: "active",
    },

    subscription: {
      plan: {
        type: String,
        enum: ["starter", "professional", "enterprise"],
        default: "starter",
      },

      status: {
        type: String,
        enum: ["trial", "active", "expired", "cancelled"],
        default: "trial",
      },

      trialEndsAt: {
        type: Date,
      },
    },

    academicSession: {
      name: {
        type: String,
        default: "2026/2027",
      },

      startDate: Date,
      endDate: Date,
    },

    timetableSettings: {
      schoolDays: {
        type: [String],
        default: () => ["monday", "tuesday", "wednesday", "thursday", "friday"],
      },
    },

    academicSettings: {
      currency: {
        type: String,
        enum: ["NGN", "USD", "GBP", "EUR"],
        default: "NGN",
      },
      gradingScale: {
        type: [{
          grade: { type: String, required: true, trim: true },
          minScore: { type: Number, required: true, min: 0, max: 100 },
          remark: { type: String, required: true, trim: true },
        }],
        default: undefined,
      },
    },
  },
  {
    timestamps: true,
  },
);

module.exports = mongoose.model("School", schoolSchema);
