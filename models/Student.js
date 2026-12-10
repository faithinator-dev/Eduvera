const mongoose = require("mongoose");

const studentSchema = new mongoose.Schema(
  {
    school: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },

    admissionNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },

    firstName: {
      type: String,
      required: true,
      trim: true,
    },

    middleName: {
      type: String,
      trim: true,
      default: "",
    },

    lastName: {
      type: String,
      required: true,
      trim: true,
    },

    dateOfBirth: {
      type: Date,
    },

    gender: {
      type: String,
      enum: ["male", "female", "other"],
    },

    phone: {
      type: String,
      trim: true,
    },

    email: {
      type: String,
      trim: true,
      lowercase: true,
    },

    portalUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    address: {
      type: String,
      trim: true,
    },

    class: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Class",
      default: null,
      index: true,
    },

    // Temporary compatibility field.
    // Keep it until all existing students are migrated.
    className: {
      type: String,
      trim: true,
      default: "",
    },

    section: {
      type: String,
      trim: true,
    },

    academicSession: {
      type: String,
      trim: true,
    },

    admissionDate: {
      type: Date,
      default: Date.now,
    },

    parentName: {
      type: String,
      trim: true,
    },

    parentPhone: {
      type: String,
      trim: true,
    },

    parentEmail: {
      type: String,
      trim: true,
      lowercase: true,
    },

    photo: {
      type: String,
      default: "",
    },

    status: {
      type: String,
      enum: ["active", "inactive", "graduated", "transferred", "withdrawn"],
      default: "active",
      index: true,
    },
  },
  {
    timestamps: true,
  },
);

studentSchema.index(
  {
    school: 1,
    admissionNumber: 1,
  },
  {
    unique: true,
  },
);

studentSchema.virtual("fullName").get(function () {
  return [this.firstName, this.middleName, this.lastName]
    .filter(Boolean)
    .join(" ");
});

studentSchema.set("toJSON", {
  virtuals: true,
});

studentSchema.set("toObject", {
  virtuals: true,
});

module.exports = mongoose.model("Student", studentSchema);
