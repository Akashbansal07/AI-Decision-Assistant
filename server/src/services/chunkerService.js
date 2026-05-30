const pdfParse = require("pdf-parse");
const logger = require("../config/logger");

const CHUNK_SIZE = 500;
const CHUNK_OVERLAP = 50;

// Separators tried in order — paragraph first, then sentence, then word
const SEPARATORS = ["\n\n", "\n", ". ", "? ", "! ", "; ", ", ", " "];

const estimateTokens = (text) =>
  Math.ceil(text.split(/\s+/).filter(Boolean).length * 1.3);

// Core recursive splitter
const splitRecursive = (text, separators = SEPARATORS) => {
  if (!text || !text.trim()) return [];

  const tokenCount = estimateTokens(text);

  // Already small enough — return as-is
  if (tokenCount <= CHUNK_SIZE) return [text.trim()];

  // Try each separator in order
  for (const separator of separators) {
    if (!text.includes(separator)) continue;

    const parts = text.split(separator).filter((p) => p.trim());
    if (parts.length <= 1) continue;

    const chunks = [];
    let current = "";
    let currentTokens = 0;

    for (const part of parts) {
      const partWithSep = current ? separator + part : part;
      const partTokens = estimateTokens(partWithSep);

      if (currentTokens + partTokens <= CHUNK_SIZE) {
        current += partWithSep;
        currentTokens += partTokens;
      } else {
        // Save current chunk if it has content
        if (current.trim()) {
          chunks.push(current.trim());
        }

        // If the single part itself is too large, recurse deeper
        const remainingSeps = separators.slice(separators.indexOf(separator) + 1);
        if (estimateTokens(part) > CHUNK_SIZE && remainingSeps.length > 0) {
          const subChunks = splitRecursive(part, remainingSeps);
          chunks.push(...subChunks);
          current = "";
          currentTokens = 0;
        } else {
          current = part;
          currentTokens = estimateTokens(part);
        }
      }
    }

    if (current.trim()) chunks.push(current.trim());

    // Success — this separator produced multiple chunks
    if (chunks.length > 1) return chunks;
  }

  // Nothing worked — hard split at word boundary as last resort
  const words = text.split(" ");
  const hardChunks = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? current + " " + word : word;
    if (estimateTokens(candidate) <= CHUNK_SIZE) {
      current = candidate;
    } else {
      if (current) hardChunks.push(current.trim());
      current = word;
    }
  }
  if (current.trim()) hardChunks.push(current.trim());
  return hardChunks;
};

// Add overlap between consecutive chunks
const addOverlap = (chunks) => {
  if (chunks.length <= 1) return chunks;

  return chunks.map((chunk, i) => {
    if (i === 0) return chunk;

    // Take last CHUNK_OVERLAP tokens worth of words from previous chunk
    const prevWords = chunks[i - 1].split(/\s+/);
    const overlapWordCount = Math.floor(CHUNK_OVERLAP / 1.3);
    const overlapWords = prevWords.slice(-overlapWordCount);
    const overlapText = overlapWords.join(" ");

    // Only prepend if it doesn't make the chunk too large
    const withOverlap = overlapText + " " + chunk;
    if (estimateTokens(withOverlap) <= CHUNK_SIZE * 1.2) {
      return withOverlap.trim();
    }
    return chunk;
  });
};

const extractAndChunk = async (fileBuffer, originalName) => {
  const startTime = Date.now();
  logger.info(`Starting PDF extraction: ${originalName}`);

  const pdfData = await pdfParse(fileBuffer);
  const totalPages = pdfData.numpages;

  // Clean text — normalize whitespace but preserve paragraph breaks
  const rawText = pdfData.text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[ \t]{3,}/g, "  ")    // collapse excessive spaces
    .replace(/\n{4,}/g, "\n\n\n")   // max 3 newlines
    .trim();

  logger.info(
    `Extracted ${rawText.length} chars, ${totalPages} pages from ${originalName}`
  );

  if (!rawText || rawText.length < 50) {
    logger.warn(`Very little text extracted from ${originalName} — may be a scanned PDF`);
    return { chunks: [], totalPages };
  }

  // Split recursively
  const rawChunks = splitRecursive(rawText);

  // Add overlap
  const chunksWithOverlap = addOverlap(rawChunks);

  // Estimate page number per chunk
  const charsPerPage = rawText.length / Math.max(totalPages, 1);
  let charOffset = 0;

  const chunks = chunksWithOverlap.map((text, index) => {
    const estimatedPage = Math.min(
      Math.ceil((charOffset + 1) / charsPerPage) + 1,
      totalPages
    );
    charOffset += text.length;

    return {
      text,
      chunkIndex: index,
      tokenCount: estimateTokens(text),
      pageNumber: estimatedPage,
      metadata: {
        source: originalName,
        chunkIndex: index,
        pageNumber: estimatedPage,
      },
    };
  });

  const elapsed = Date.now() - startTime;

  logger.info({
    event: "chunking_complete",
    filename: originalName,
    totalChunks: chunks.length,
    totalPages,
    avgTokensPerChunk: Math.round(
      chunks.reduce((s, c) => s + c.tokenCount, 0) / chunks.length
    ),
    elapsedMs: elapsed,
  });

  return { chunks, totalPages, rawText };
};

module.exports = { extractAndChunk };