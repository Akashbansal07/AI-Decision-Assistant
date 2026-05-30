const mongoose = require("mongoose");

const citationSchema = new mongoose.Schema({
  chunkId:    { type: String },
  pageNumber: { type: Number },
  chunkIndex: { type: Number },
  score:      { type: Number },
  text:       { type: String },
  source:     { type: String },
});

const metadataSchema = new mongoose.Schema({
  chunksRetrieved:    { type: Number },
  retrievalLatencyMs: { type: Number },
  llmLatencyMs:       { type: Number },
  totalLatencyMs:     { type: Number },
  model:              { type: String },
  topScore:           { type: Number },
});

const evaluationSchema = new mongoose.Schema({
  faithfulness: { type: mongoose.Schema.Types.Mixed },
  citationCoverage: { type: mongoose.Schema.Types.Mixed },
});

const chatHistorySchema = new mongoose.Schema(
  {
    sessionId:  { type: String, required: true, index: true },
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Document",
      required: true,
      index: true,
    },
    question:   { type: String, required: true },
    answer:     { type: String, required: true },
    citations:  { type: [citationSchema], default: [] },
    metadata:   { type: metadataSchema, default: () => ({}) },
    evaluation: { type: evaluationSchema, default: () => ({}) },
  },
  { timestamps: true }
);

chatHistorySchema.index({ documentId: 1, createdAt: -1 });

module.exports = mongoose.model("ChatHistory", chatHistorySchema);