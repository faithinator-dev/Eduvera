const mongoose = require("mongoose");

const roleChangeLogSchema = new mongoose.Schema({
  school: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "School",
    required: true,
    index: true
  },
  changedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true
  },
  targetUser: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true
  },
  previousRole: {
    type: String,
    required: true
  },
  newRole: {
    type: String,
    required: true
  },
  changedAt: {
    type: Date,
    default: Date.now,
    index: true
  }
}, { timestamps: true });

roleChangeLogSchema.index({ school: 1, changedAt: -1 });

module.exports = mongoose.model("RoleChangeLog", roleChangeLogSchema);
