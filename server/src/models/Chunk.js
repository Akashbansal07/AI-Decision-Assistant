const mongoose = require("mongoose");

const chunkSchema = new mongoose.Schema(
  {
    documentId:  { type: mongoose.Schema.Types.ObjectId, ref: "Document", required: true },
    pineconeId:  { type: String, required: true, unique: true },
    chunkIndex:  { type: Number, required: true },
    text:        { type: String, required: true },
    tokenCount:  { type: Number },
    pageNumber:  { type: Number },
    metadata:    { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

chunkSchema.index({ documentId: 1, chunkIndex: 1 });

module.exports = mongoose.model("Chunk", chunkSchema);