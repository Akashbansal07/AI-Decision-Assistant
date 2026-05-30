const OpenAI = require("openai");
const logger = require("../config/logger");

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// Tradeoff: text-embedding-3-small = $0.02/1M tokens, 1536 dims.
// text-embedding-3-large = 5x cost, marginally better. Small wins for demo.
const EMBEDDING_MODEL = "text-embedding-3-small";
const BATCH_SIZE = 100; // OpenAI max per request

const embedBatch = async (texts) => {
  const response = await openai.embeddings.create({
    model: EMBEDDING_MODEL,
    input: texts,
  });
  return response.data.map((d) => d.embedding);
};

const embedChunks = async (chunks) => {
  const startTime = Date.now();
  const allEmbeddings = [];

  for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
    const batch = chunks.slice(i, i + BATCH_SIZE);
    const texts = batch.map((c) => c.text);
    logger.debug(`Embedding batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(chunks.length / BATCH_SIZE)}`);

    const embeddings = await embedBatch(texts);
    allEmbeddings.push(...embeddings);
  }

  const elapsed = Date.now() - startTime;
  logger.info(`Embedded ${chunks.length} chunks in ${elapsed}ms`);

  return allEmbeddings;
};

module.exports = { embedChunks };