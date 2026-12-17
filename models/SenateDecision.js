const mongoose = require("mongoose");

const senateDecisionSchema = new mongoose.Schema(
  {
    school: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    actor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    action: {
      type: String,
      enum: [
        "exam_submitted",
        "exam_approved",
        "exam_rejected",
        "results_submitted",
        "results_approved",
        "results_rejected",
        "results_bulk_approved",
        "results_reopened",
        "term_closed",
        "session_closed",
      ],
      required: true,
      index: true,
    },
    targetType: {
      type: String,
      enum: ["examination", "examination_subject", "academic_term", "academic_session"],
      required: true,
    },
    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    sessionName: { type: String, trim: true, default: "" },
    note: { type: String, trim: true, maxlength: 1000, default: "" },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

senateDecisionSchema.index({ school: 1, createdAt: -1 });
senateDecisionSchema.index({ school: 1, targetType: 1, targetId: 1, createdAt: -1 });

module.exports = mongoose.model("SenateDecision", senateDecisionSchema);
