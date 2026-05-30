const mongoose = require("mongoose");

const documentSchema = new mongoose.Schema(
  {
    filename:       { type: String, required: true },
    originalName:   { type: String, required: true },
    fileSize:       { type: Number },
    mimeType:       { type: String },
    totalChunks:    { type: Number, default: 0 },
    totalPages:     { type: Number, default: 0 },
    status: {
      type: String,
      enum: ["processing", "completed", "failed"],
      default: "processing",
    },
    pineconeNamespace: { type: String },
    processingError:   { type: String },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Document", documentSchema);