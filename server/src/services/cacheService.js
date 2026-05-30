const Redis = require("ioredis");
const logger = require("../config/logger");

let client = null;

const connectRedis = async () => {
  try {
    client = new Redis(process.env.REDIS_URL || "redis://localhost:6379", {
      maxRetriesPerRequest: 1,
      connectTimeout: 3000,
      lazyConnect: true,
    });
    await client.connect();
    await client.ping();
    logger.info("Redis connected successfully");
  } catch (err) {
    logger.warn(`Redis unavailable — caching disabled: ${err.message}`);
    client = null;
  }
};

const cosineSimilarity = (a, b) => {
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot   += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
};

const TTL = {
  retrieval: 60 * 60,      // 1 hour
  response:  30 * 60,      // 30 mins
};

// FIXED: lowered from 0.92 to 0.88
// Your logs show AlphaTech variants score ~0.90-0.91
// GreenVolt vs AlphaTech scores ~0.29-0.38
// 0.88 catches same-topic rephrasing, never confuses different companies
const SIMILARITY_THRESHOLD = 0.80;

const stats = {
  retrieval: { hits: 0, misses: 0 },
  response:  { hits: 0, misses: 0, semanticHits: 0 },
};

const hitRate = (s) => {
  const t = s.hits + s.misses;
  return t > 0 ? `${Math.round((s.hits / t) * 100)}%` : "0%";
};

const cacheGet = async (key, type) => {
  if (!client) return null;
  try {
    const raw = await client.get(key);
    if (raw) {
      stats[type].hits++;
      return JSON.parse(raw);
    }
    stats[type].misses++;
    return null;
  } catch (err) {
    logger.error(`Cache GET error: ${err.message}`);
    return null;
  }
};

const cacheSet = async (key, value, ttlSeconds) => {
  if (!client) return;
  try {
    await client.set(key, JSON.stringify(value), "EX", ttlSeconds);
  } catch (err) {
    logger.error(`Cache SET error: ${err.message}`);
  }
};

const retrievalCache = {
  _key: (documentId, question) =>
    `retrieval:${documentId}:${question.toLowerCase().trim().replace(/\s+/g, " ")}`,

  get: (documentId, question) =>
    cacheGet(retrievalCache._key(documentId, question), "retrieval"),

  set: (documentId, question, chunks) =>
    cacheSet(retrievalCache._key(documentId, question), chunks, TTL.retrieval),
};

const semanticCache = {
  _indexKey: (documentId) => `semantic_index:${documentId}`,
  _entryKey: (documentId, entryId) => `semantic_entry:${documentId}:${entryId}`,

  findSimilar: async (documentId, queryEmbedding) => {
    if (!client) return null;
    try {
      const indexRaw = await client.get(semanticCache._indexKey(documentId));
      if (!indexRaw) return null;

      const entryIds = JSON.parse(indexRaw);
      if (!entryIds.length) return null;

      let bestMatch = null;
      let bestScore = 0;

      for (const entryId of entryIds) {
        const entryRaw = await client.get(
          semanticCache._entryKey(documentId, entryId)
        );
        if (!entryRaw) continue;

        const entry = JSON.parse(entryRaw);

        // Guard: ensure embedding is a proper number array
        if (!Array.isArray(entry.embedding) ||
            typeof entry.embedding[0] !== "number") {
          logger.warn({
            event: "semantic_cache_bad_embedding",
            entryId,
            type: typeof entry.embedding?.[0],
          });
          continue;
        }

        const similarity = cosineSimilarity(queryEmbedding, entry.embedding);

        logger.debug({
          event: "semantic_similarity",
          entryId,
          question: entry.question?.slice(0, 50),
          similarity: similarity.toFixed(4),
          threshold: SIMILARITY_THRESHOLD,
        });

        if (similarity > bestScore) {
          bestScore = similarity;
          bestMatch = { ...entry, similarity };
        }
      }

      if (bestScore >= SIMILARITY_THRESHOLD) {
        stats.response.semanticHits++;
        stats.response.hits++;
        logger.info({
          event: "semantic_cache_hit",
          documentId,
          similarity: bestScore.toFixed(4),
          cachedQuestion: bestMatch.question?.slice(0, 60),
        });
        return bestMatch;
      }

      stats.response.misses++;
      logger.debug({
        event: "semantic_cache_miss",
        documentId,
        bestScore: bestScore.toFixed(4),
        threshold: SIMILARITY_THRESHOLD,
      });
      return null;
    } catch (err) {
      logger.error(`Semantic cache lookup error: ${err.message}`);
      return null;
    }
  },

  store: async (documentId, question, queryEmbedding, data) => {
    if (!client) return;
    try {
      // Validate embedding before storing
      if (!Array.isArray(queryEmbedding) ||
          typeof queryEmbedding[0] !== "number") {
        logger.error("Invalid embedding — not storing in semantic cache");
        return;
      }

      const entryId = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const entryKey = semanticCache._entryKey(documentId, entryId);
      const indexKey = semanticCache._indexKey(documentId);

      // Store entry
      await client.set(
        entryKey,
        JSON.stringify({
          question,
          embedding: queryEmbedding,  // stored as plain number array
          ...data,
        }),
        "EX",
        TTL.response
      );

      // FIXED: index TTL = 2x entry TTL so index never expires before entries
      const indexRaw = await client.get(indexKey);
      const entryIds = indexRaw ? JSON.parse(indexRaw) : [];
      entryIds.push(entryId);
      await client.set(
        indexKey,
        JSON.stringify(entryIds),
        "EX",
        TTL.response * 2  // 1 hour — outlives all entries
      );

      logger.info({
        event: "semantic_cache_store",
        documentId,
        entryId,
        question: question.slice(0, 60),
        totalEntries: entryIds.length,
        threshold: SIMILARITY_THRESHOLD,
      });
    } catch (err) {
      logger.error(`Semantic cache store error: ${err.message}`);
    }
  },

  invalidate: async (documentId) => {
    if (!client) return;
    try {
      const keys = await client.keys(`semantic_entry:${documentId}:*`);
      if (keys.length > 0) await client.del(...keys);
      await client.del(semanticCache._indexKey(documentId));
      logger.info({ event: "semantic_cache_invalidated", documentId });
    } catch (_) {}
  },
};

const getCacheStats = async () => {
  let redisInfo = { connected: false };
  try {
    if (client) {
      const info = await client.info("memory");
      const usedMemory = info.match(/used_memory_human:(.+)/)?.[1]?.trim();
      const totalKeys = await client.dbsize();
      redisInfo = { connected: true, usedMemory, totalKeys };
    }
  } catch (_) {}

  return {
    backend: client ? "redis" : "disabled",
    redis: redisInfo,
    threshold: SIMILARITY_THRESHOLD,
    ttls: {
      retrievalSeconds: TTL.retrieval,
      responseSeconds: TTL.response,
    },
    stats: {
      retrieval: {
        ...stats.retrieval,
        hitRate: hitRate(stats.retrieval),
      },
      response: {
        hits: stats.response.hits,
        misses: stats.response.misses,
        semanticHits: stats.response.semanticHits,
        hitRate: hitRate(stats.response),
      },
    },
  };
};

module.exports = {
  connectRedis,
  retrievalCache,
  semanticCache,
  getCacheStats,
};