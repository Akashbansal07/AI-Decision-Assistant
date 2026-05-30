const { v4: uuidv4 } = require("uuid");
const Document = require("../models/Document");
const Chunk = require("../models/Chunk");
const ChatHistory = require("../models/ChatHistory");
const { embedChunks } = require("../services/embeddingService");
const { retrieveChunks } = require("../services/retrieverService");
const { streamAnswer } = require("../services/llmService");
const {
  evaluateFaithfulness,
  evaluateCitationCoverage,
} = require("../services/evaluationService");
const {
  retrievalCache,
  semanticCache,
} = require("../services/cacheService");
const logger = require("../config/logger");

const queryStream = async (req, res, next) => {
  const totalStart = Date.now();
  let responseEnded = false;

  const safeWrite = (event, data) => {
    if (responseEnded) return;
    try {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    } catch (_) {}
  };

  try {
    const { question, documentId, sessionId } = req.body;

    if (!question?.trim())
      return res.status(400).json({ error: "Question is required" });
    if (!documentId)
      return res.status(400).json({ error: "documentId is required" });

    const doc = await Document.findById(documentId);
    if (!doc) return res.status(404).json({ error: "Document not found" });
    if (doc.status !== "completed")
      return res.status(400).json({ error: "Document is still processing" });

    const sid = sessionId || uuidv4();

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();
    req.on("close", () => { responseEnded = true; });

    // ── STEP 1: Embed question ─────────────────────────────────────────────
    // We need this embedding for both retrieval AND semantic cache lookup
    const retrievalStart = Date.now();
    const embeddings = await embedChunks([{ text: question }]);
    const queryEmbedding = embeddings[0];

    // ── STEP 2: Semantic cache check ───────────────────────────────────────
    // Compare question embedding against all cached embeddings for this doc
    // If cosine similarity > 0.92 → same question different phrasing → serve cache
    // "tell me about AlphaTech" similarity to "AlphaTech details" ≈ 0.94 → HIT
    // "tell me about AlphaTech" similarity to "tell me about GreenVolt" ≈ 0.71 → MISS
    const cachedResponse = await semanticCache.findSimilar(
      documentId,
      queryEmbedding
    );

    if (cachedResponse) {
      safeWrite("citations", {
        chunks: cachedResponse.citations,
        sessionId: sid,
        fromCache: true,
        similarity: cachedResponse.similarity?.toFixed(3),
      });

      // Stream word by word for consistent UX
      const words = cachedResponse.answer.split(" ");
      for (const word of words) {
        if (responseEnded) break;
        safeWrite("token", { token: word + " " });
        await new Promise((r) => setTimeout(r, 6));
      }

      safeWrite("done", {
        sessionId: sid,
        fromCache: true,
        similarity: cachedResponse.similarity?.toFixed(3),
        cachedQuestion: cachedResponse.question,
        metadata: {
          ...cachedResponse.metadata,
          fromCache: true,
          similarity: cachedResponse.similarity,
        },
      });

      responseEnded = true;
      res.end();
      return;
    }

    // ── STEP 3: Retrieval cache check ──────────────────────────────────────
    // Exact question match → skip Pinecone
    let chunks = await retrievalCache.get(documentId, question);
    let fromRetrievalCache = false;

    if (chunks) {
      fromRetrievalCache = true;
      logger.info({
        event: "retrieval_cache_hit",
        documentId,
        question: question.slice(0, 60),
      });
    } else {
      // ── STEP 4: Pinecone vector search ───────────────────────────────────
      const topK = parseInt(process.env.TOP_K_CHUNKS) || 10;
      const pineconeMatches = await retrieveChunks(
        queryEmbedding,
        doc.pineconeNamespace,
        topK
      );

      if (!pineconeMatches.length) {
        safeWrite("error", { message: "No relevant context found in document" });
        responseEnded = true;
        res.end();
        return;
      }

      // ── STEP 5: MongoDB full text fetch ──────────────────────────────────
      const pineconeIds = pineconeMatches.map((m) => m.id);
      const mongoChunks = await Chunk.find({
        pineconeId: { $in: pineconeIds },
      }).lean();

      chunks = pineconeMatches
        .map((match) => {
          const mongoChunk = mongoChunks.find(
            (c) => c.pineconeId === match.id
          );
          return {
            id: match.id,
            score: match.score,
            text: mongoChunk?.text || match.text || "",
            pageNumber: mongoChunk?.pageNumber ?? match.pageNumber,
            chunkIndex: mongoChunk?.chunkIndex ?? match.chunkIndex,
            source: match.source,
            documentId: match.documentId,
          };
        })
        .filter((c) => c.text.length > 0);

      // Cache retrieval result for exact same question next time
      await retrievalCache.set(documentId, question, chunks);

      logger.info({
        event: "retrieval_complete",
        chunks: chunks.length,
        topScore: chunks[0]?.score,
        latencyMs: Date.now() - retrievalStart,
      });
    }

    const retrievalLatency = Date.now() - retrievalStart;

    // ── STEP 6: Send citations ─────────────────────────────────────────────
    safeWrite("citations", {
      chunks: chunks.map((c) => ({
        id: c.id,
        score: c.score,
        text: c.text.slice(0, 300),
        pageNumber: c.pageNumber,
        chunkIndex: c.chunkIndex,
        source: c.source,
      })),
      sessionId: sid,
      fromRetrievalCache,
    });

    // ── STEP 7: Stream LLM answer ──────────────────────────────────────────
    const llmStart = Date.now();
    let fullAnswer = "";

    await streamAnswer(
      question,
      chunks,
      (token) => safeWrite("token", { token }),
      (complete) => { fullAnswer = complete; }
    );

    const llmLatency = Date.now() - llmStart;
    const totalLatency = Date.now() - totalStart;
    const citationCoverage = evaluateCitationCoverage(fullAnswer);

    const metadata = {
      chunksRetrieved: chunks.length,
      retrievalLatencyMs: retrievalLatency,
      llmLatencyMs: llmLatency,
      totalLatencyMs: totalLatency,
      topScore: chunks[0]?.score ?? 0,
      model: "gpt-4o-mini",
      citationCoverage: citationCoverage.score,
      fromRetrievalCache,
      fromCache: false,
    };

    // ── STEP 8: Done event ─────────────────────────────────────────────────
    safeWrite("done", { sessionId: sid, metadata });
    responseEnded = true;
    res.end();

    // ── STEP 9: Store in semantic cache ───────────────────────────────────
    // Store question embedding + answer so future similar questions hit cache
    await semanticCache.store(documentId, question, queryEmbedding, {
      answer: fullAnswer,
      citations: chunks.map((c) => ({
        id: c.id,
        score: c.score,
        text: c.text.slice(0, 300),
        pageNumber: c.pageNumber,
        chunkIndex: c.chunkIndex,
        source: c.source,
      })),
      metadata,
    });

    // ── STEP 10: Save history + eval async ────────────────────────────────
    setImmediate(async () => {
      try {
        const saved = await ChatHistory.create({
          sessionId: sid,
          documentId: doc._id,
          question,
          answer: fullAnswer,
          citations: chunks.map((c) => ({
            chunkId: c.id,
            pageNumber: c.pageNumber,
            chunkIndex: c.chunkIndex,
            score: c.score,
            text: c.text.slice(0, 500),
            source: c.source,
          })),
          metadata,
          evaluation: { citationCoverage },
        });

        const faithfulness = await evaluateFaithfulness(
          question,
          fullAnswer,
          chunks
        );

        await ChatHistory.findByIdAndUpdate(saved._id, {
          $set: { "evaluation.faithfulness": faithfulness },
        });

        logger.info({
          event: "eval_complete",
          sessionId: sid,
          faithfulness: faithfulness.faithfulness_score,
          verdict: faithfulness.verdict,
        });
      } catch (err) {
        logger.error(`Post-query processing failed: ${err.message}`);
      }
    });

    logger.info({
      event: "query_complete",
      documentId,
      sessionId: sid,
      totalLatencyMs: totalLatency,
      fromRetrievalCache,
    });

  } catch (err) {
    logger.error(`Query failed: ${err.message}`);
    if (!responseEnded) {
      if (!res.headersSent) return next(err);
      safeWrite("error", { message: err.message });
      responseEnded = true;
      res.end();
    }
  }
};

const getHistory = async (req, res, next) => {
  try {
    const { documentId } = req.params;
    const { page = 1, limit = 20 } = req.query;

    const [history, total] = await Promise.all([
      ChatHistory.find({ documentId })
        .sort({ createdAt: -1 })
        .skip((Number(page) - 1) * Number(limit))
        .limit(Number(limit))
        .lean(),
      ChatHistory.countDocuments({ documentId }),
    ]);

    res.json({ history, total, page: Number(page) });
  } catch (err) {
    next(err);
  }
};

module.exports = { queryStream, getHistory };