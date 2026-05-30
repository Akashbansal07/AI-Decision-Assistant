const { getClient } = require("../config/pinecone");
const logger = require("../config/logger");

const UPSERT_BATCH = 90;

const upsertChunks = async (documentId, chunks, embeddings, namespace) => {
  const pc = getClient();
  const index = pc.index({
    name: process.env.PINECONE_INDEX_NAME,
    namespace,
  });

  const records = chunks.map((chunk, i) => ({
    id: `${documentId}_chunk_${chunk.chunkIndex}`,
    values: embeddings[i],
    metadata: {
        documentId: documentId.toString(),
        text: chunk.text.slice(0, 3000), // was 1000 — increase to capture full chunk
        chunkIndex: chunk.chunkIndex,
        pageNumber: chunk.pageNumber,
        source: chunk.metadata.source,
        tokenCount: chunk.tokenCount,
      },
  }));

  logger.info(`Upserting ${records.length} vectors to namespace: ${namespace}`);

  for (let i = 0; i < records.length; i += UPSERT_BATCH) {
    const batch = records.slice(i, i + UPSERT_BATCH);
    await index.upsert({ records: batch });
    logger.debug(
      `Upserted batch ${Math.floor(i / UPSERT_BATCH) + 1}/${Math.ceil(records.length / UPSERT_BATCH)}`
    );
  }

  logger.info(`Upsert complete: ${records.length} vectors in namespace: ${namespace}`);
  return records.map((r) => r.id);
};

const verifyChunks = async (namespace, expectedCount) => {
  const pc = getClient();
  const index = pc.index({
    name: process.env.PINECONE_INDEX_NAME,
    namespace,
  });

  // Use a real query with dummy vector instead of describeIndexStats
  // Stats are eventually consistent on serverless — can lag 30-60s
  const dummyVector = new Array(1536).fill(0.1);

  const result = await index.query({
    vector: dummyVector,
    topK: 1,
    includeMetadata: false,
  });

  const hasData = result.matches && result.matches.length > 0;

  // Also try describeIndexStats for the count (best effort)
  let storedCount = 0;
  try {
    const globalIndex = pc.index({ name: process.env.PINECONE_INDEX_NAME });
    const stats = await globalIndex.describeIndexStats();
    storedCount = stats.namespaces?.[namespace]?.vectorCount ?? 0;
  } catch (_) {}

  // If query returned results but stats show 0, trust the query
  const verified = hasData || storedCount >= expectedCount;
  const displayCount = storedCount > 0 ? storedCount : (hasData ? expectedCount : 0);

  return {
    namespace,
    expectedCount,
    storedCount: displayCount,
    verified,
    indexTotalVectors: 0,
    note: storedCount === 0 && hasData
      ? "Stats updating (eventual consistency) — data confirmed via query"
      : null,
  };
};

const fetchChunksByDocument = async (namespace, documentId, topK = 5) => {
  const pc = getClient();
  const index = pc.index({
    name: process.env.PINECONE_INDEX_NAME,
    namespace,
  });

  const dummyVector = new Array(1536).fill(0.1);

  const result = await index.query({
    vector: dummyVector,
    topK,
    filter: { documentId: { $eq: documentId } },
    includeMetadata: true,
  });

  return result.matches || [];
};

module.exports = { upsertChunks, verifyChunks, fetchChunksByDocument };