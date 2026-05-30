const { getClient } = require("../config/pinecone");
const logger = require("../config/logger");

const retrieveChunks = async (queryEmbedding, namespace, topK = 5) => {
  const startTime = Date.now();
  const pc = getClient();

  const index = pc.index({
    name: process.env.PINECONE_INDEX_NAME,
    namespace,
  });

  const result = await index.query({
    vector: queryEmbedding,
    topK,
    includeMetadata: true,
  });

  const matches = result.matches || [];
  const elapsed = Date.now() - startTime;

  logger.info({
    event: "retrieval",
    namespace,
    topK,
    returned: matches.length,
    latencyMs: elapsed,
    topScore: matches[0]?.score ?? 0,
  });

  return matches.map((m) => ({
    id: m.id,
    score: m.score,
    text: m.metadata?.text || "",
    pageNumber: m.metadata?.pageNumber,
    chunkIndex: m.metadata?.chunkIndex,
    source: m.metadata?.source,
    documentId: m.metadata?.documentId,
  }));
};

module.exports = { retrieveChunks };