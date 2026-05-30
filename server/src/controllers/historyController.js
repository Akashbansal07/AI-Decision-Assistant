const mongoose = require("mongoose");
const ChatHistory = require("../models/ChatHistory");
const Document = require("../models/Document");
const logger = require("../config/logger");

const getDocumentHistory = async (req, res, next) => {
  try {
    const { documentId } = req.params;
    const { page = 1, limit = 20 } = req.query;

    const doc = await Document.findById(documentId).lean();
    if (!doc) return res.status(404).json({ error: "Document not found" });

    const [history, total] = await Promise.all([
      ChatHistory.find({ documentId })
        .sort({ createdAt: -1 })
        .skip((Number(page) - 1) * Number(limit))
        .limit(Number(limit))
        .lean(),
      ChatHistory.countDocuments({ documentId }),
    ]);

    logger.info({ event: "history_fetch", documentId, total, page: Number(page) });

    res.json({
      document: {
        id: doc._id,
        filename: doc.originalName,
        totalChunks: doc.totalChunks,
      },
      history,
      total,
      page: Number(page),
      totalPages: Math.ceil(total / Number(limit)),
    });
  } catch (err) {
    next(err);
  }
};

const getSessionHistory = async (req, res, next) => {
  try {
    const { sessionId } = req.params;
    const history = await ChatHistory.find({ sessionId })
      .sort({ createdAt: 1 })
      .lean();
    res.json({ sessionId, history, total: history.length });
  } catch (err) {
    next(err);
  }
};

const deleteHistory = async (req, res, next) => {
  try {
    const deleted = await ChatHistory.findByIdAndDelete(req.params.id);
    if (!deleted)
      return res.status(404).json({ error: "History entry not found" });
    logger.info({ event: "history_delete", id: req.params.id });
    res.json({ success: true, deleted: req.params.id });
  } catch (err) {
    next(err);
  }
};

const getDocumentStats = async (req, res, next) => {
  try {
    const { documentId } = req.params;

    const stats = await ChatHistory.aggregate([
      { $match: { documentId: new mongoose.Types.ObjectId(documentId) } },
      {
        $group: {
          _id: null,
          totalQueries:        { $sum: 1 },
          avgRetrievalLatency: { $avg: "$metadata.retrievalLatencyMs" },
          avgLlmLatency:       { $avg: "$metadata.llmLatencyMs" },
          avgTotalLatency:     { $avg: "$metadata.totalLatencyMs" },
          avgTopScore:         { $avg: "$metadata.topScore" },
          avgChunksRetrieved:  { $avg: "$metadata.chunksRetrieved" },
        },
      },
    ]);

    const result = stats[0] || {
      totalQueries: 0,
      avgRetrievalLatency: 0,
      avgLlmLatency: 0,
      avgTotalLatency: 0,
      avgTopScore: 0,
      avgChunksRetrieved: 0,
    };

    Object.keys(result).forEach((k) => {
      if (typeof result[k] === "number")
        result[k] = Math.round(result[k] * 100) / 100;
    });

    res.json({ documentId, stats: result });
  } catch (err) {
    next(err);
  }
};

const getEvalStats = async (req, res, next) => {
  try {
    const { documentId } = req.params;

    const results = await ChatHistory.find(
      { documentId },
      { question: 1, evaluation: 1, metadata: 1, createdAt: 1 }
    )
      .sort({ createdAt: -1 })
      .lean();

    const scored = results.filter(
      (r) => r.evaluation?.faithfulness?.faithfulness_score != null
    );

    const avgFaithfulness = scored.length
      ? Math.round(
          (scored.reduce(
            (a, b) => a + b.evaluation.faithfulness.faithfulness_score, 0
          ) / scored.length) * 100
        ) / 100
      : null;

    const verdictCounts = scored.reduce((acc, r) => {
      const v = r.evaluation?.faithfulness?.verdict || "unknown";
      acc[v] = (acc[v] || 0) + 1;
      return acc;
    }, {});

    const avgCitationCoverage = results.filter(
      (r) => r.evaluation?.citationCoverage?.score != null
    ).reduce((acc, r, _, arr) => {
      return acc + r.evaluation.citationCoverage.score / arr.length;
    }, 0);

    res.json({
      documentId,
      totalQueries: results.length,
      totalEvaluated: scored.length,
      avgFaithfulness,
      avgCitationCoverage: Math.round(avgCitationCoverage * 100) / 100,
      verdictCounts,
      results: results.map((r) => ({
        id: r._id,
        question: r.question,
        faithfulness: r.evaluation?.faithfulness?.faithfulness_score,
        verdict: r.evaluation?.faithfulness?.verdict,
        citationCoverage: r.evaluation?.citationCoverage?.score,
        hallucinated: r.evaluation?.faithfulness?.hallucinated_claims,
        totalLatencyMs: r.metadata?.totalLatencyMs,
        createdAt: r.createdAt,
      })),
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getDocumentHistory,
  getSessionHistory,
  deleteHistory,
  getDocumentStats,
  getEvalStats,
};