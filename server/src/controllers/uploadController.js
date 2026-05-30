const { v4: uuidv4 } = require("uuid");
const Document = require("../models/Document");
const Chunk = require("../models/Chunk");
const { extractAndChunk } = require("../services/chunkerService");
const { embedChunks } = require("../services/embeddingService");
const { upsertChunks, verifyChunks, fetchChunksByDocument } = require("../services/pineconeService");
const logger = require("../config/logger");

// POST /api/upload
const uploadDocument = async (req, res, next) => {
  const startTime = Date.now();

  try {
    if (!req.file) return res.status(400).json({ error: "No file uploaded" });

    const { originalname, buffer, size, mimetype } = req.file;
    const namespace = `doc_${uuidv4().replace(/-/g, "").slice(0, 12)}`;

    // 1. Save document record
    const doc = await Document.create({
      filename: originalname,
      originalName: originalname,
      fileSize: size,
      mimeType: mimetype,
      status: "processing",
      pineconeNamespace: namespace,
    });

    logger.info(`Document created: ${doc._id} — ${originalname}`);

    // 2. Extract + chunk
    const { chunks, totalPages } = await extractAndChunk(buffer, originalname);

    if (!chunks || chunks.length === 0) {
      await Document.findByIdAndUpdate(doc._id, {
        status: "failed",
        processingError: "No chunks extracted from document",
      });
      return res.status(422).json({ error: "Could not extract text from this PDF" });
    }

    // 3. Embed
    const embeddings = await embedChunks(chunks);

    // 4. Upsert to Pinecone
    const vectorIds = await upsertChunks(doc._id, chunks, embeddings, namespace);

    // 5. Save chunks to MongoDB
    const chunkDocs = chunks.map((chunk, i) => ({
      documentId: doc._id,
      pineconeId: vectorIds[i],
      chunkIndex: chunk.chunkIndex,
      text: chunk.text,
      tokenCount: chunk.tokenCount,
      pageNumber: chunk.pageNumber,
      metadata: chunk.metadata,
    }));

    await Chunk.insertMany(chunkDocs);

    // 6. Update document status
    await Document.findByIdAndUpdate(doc._id, {
      status: "completed",
      totalChunks: chunks.length,
      totalPages,
    });

    const elapsed = Date.now() - startTime;
    logger.info(`Upload pipeline complete: ${doc._id} in ${elapsed}ms`);

    res.status(201).json({
      success: true,
      document: {
        id: doc._id,
        filename: originalname,
        totalChunks: chunks.length,
        totalPages,
        namespace,
        processingTimeMs: elapsed,
      },
    });
  } catch (err) {
    // Mark document as failed if it was created
    logger.error(`Upload failed: ${err.message}`);
    next(err);
  }
};

// GET /api/upload/documents
const getDocuments = async (req, res, next) => {
  try {
    const docs = await Document.find().sort({ createdAt: -1 }).lean();
    res.json({ documents: docs });
  } catch (err) {
    next(err);
  }
};

// GET /api/upload/verify/:docId
const verifyDocument = async (req, res, next) => {
  try {
    const doc = await Document.findById(req.params.docId);
    if (!doc) return res.status(404).json({ error: "Document not found" });

    if (doc.status !== "completed") {
      return res.json({
        document: { id: doc._id, filename: doc.filename, status: doc.status, totalChunks: doc.totalChunks },
        pinecone: { verified: false, reason: `Document status is ${doc.status}` },
        sampleChunks: [],
      });
    }

    const verification = await verifyChunks(doc.pineconeNamespace, doc.totalChunks);
    const sampleChunks = await fetchChunksByDocument(
      doc.pineconeNamespace,
      doc._id.toString(),
      5
    );

    res.json({
      document: {
        id: doc._id,
        filename: doc.filename,
        status: doc.status,
        totalChunks: doc.totalChunks,
        totalPages: doc.totalPages,
        namespace: doc.pineconeNamespace,
      },
      pinecone: verification,
      sampleChunks: sampleChunks.map((m) => ({
        id: m.id,
        score: m.score,
        text: m.metadata?.text
          ? m.metadata.text.slice(0, 200) + "..."
          : "No text available",
        page: m.metadata?.pageNumber,
        chunkIndex: m.metadata?.chunkIndex,
      })),
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/upload/chunks/:docId
const getChunks = async (req, res, next) => {
  try {
    const { page = 1, limit = 20 } = req.query;
    const skip = (Number(page) - 1) * Number(limit);

    const [chunks, total] = await Promise.all([
      Chunk.find({ documentId: req.params.docId })
        .sort({ chunkIndex: 1 })
        .skip(skip)
        .limit(Number(limit))
        .lean(),
      Chunk.countDocuments({ documentId: req.params.docId }),
    ]);

    res.json({
      chunks,
      total,
      page: Number(page),
      totalPages: Math.ceil(total / Number(limit)),
    });
  } catch (err) {
    next(err);
  }
};

module.exports = { uploadDocument, getDocuments, verifyDocument, getChunks };