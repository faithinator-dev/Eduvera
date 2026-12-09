const mongoose = require("mongoose");

const classSubjectSchema = new mongoose.Schema(
  {
    school: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },

    class: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Class",
      required: true,
      index: true,
    },

    subject: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Subject",
      required: true,
      index: true,
    },

    teacher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    academicSession: {
      type: String,
      required: true,
      trim: true,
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

// One subject can only be assigned once to a class in a session.
classSubjectSchema.index(
  {
    school: 1,
    class: 1,
    subject: 1,
    academicSession: 1,
  },
  {
    unique: true,
  },
);

classSubjectSchema.index({
  school: 1,
  subject: 1,
  academicSession: 1,
});

module.exports = mongoose.model("ClassSubject", classSubjectSchema);
