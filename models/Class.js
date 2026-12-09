const mongoose = require("mongoose");

const classSchema = new mongoose.Schema(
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

    section: {
      type: String,
      trim: true,
      default: "",
    },

    academicSession: {
      type: String,
      required: true,
      trim: true,
    },

    classTeacher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    capacity: {
      type: Number,
      min: 1,
      default: 40,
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

classSchema.index(
  {
    school: 1,
    code: 1,
  },
  {
    unique: true,
  },
);

classSchema.index({
  school: 1,
  name: 1,
  section: 1,
  academicSession: 1,
});

classSchema.virtual("displayName").get(function () {
  return this.section ? `${this.name} ${this.section}` : this.name;
});

classSchema.set("toJSON", {
  virtuals: true,
});

classSchema.set("toObject", {
  virtuals: true,
});

module.exports = mongoose.model("Class", classSchema);
