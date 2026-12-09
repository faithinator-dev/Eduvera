const mongoose = require("mongoose");

const subjectSchema = new mongoose.Schema(
  {
    school: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },

    name: {
      type: String,
      required: true,
      trim: true,
    },

    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },

    shortName: {
      type: String,
      trim: true,
      default: "",
    },

    description: {
      type: String,
      trim: true,
      default: "",
    },

    category: {
      type: String,
      enum: ["core", "elective", "vocational", "other"],
      default: "core",
    },

    status: {
      type: String,
      enum: ["active", "inactive"],
      default: "active",
      index: true,
    },
  },
  {
    timestamps: true,
  },
);

subjectSchema.index(
  {
    school: 1,
    code: 1,
  },
  {
    unique: true,
  },
);

subjectSchema.index({
  school: 1,
  name: 1,
});

subjectSchema.virtual("displayName").get(function () {
  return this.shortName
    ? `${this.name} (${this.shortName})`
    : this.name;
});

subjectSchema.set("toJSON", {
  virtuals: true,
});

subjectSchema.set("toObject", {
  virtuals: true,
});

module.exports = mongoose.model("Subject", subjectSchema);
