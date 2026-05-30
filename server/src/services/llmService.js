const OpenAI = require("openai");
const logger = require("../config/logger");

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const SYSTEM_PROMPT = `You are an expert AI decision support assistant. Your job is to help users make informed decisions based on documents they have uploaded.

When answering:
1. Base your answer ONLY on the provided context chunks
2. Always cite which chunk/page your information comes from using [Chunk X, Page Y] format
3. Provide clear reasoning: what the evidence shows, what risks exist, what conclusions can be drawn
4. If the context doesn't contain enough information, say so clearly
5. Structure longer answers with: Summary → Evidence → Risks → Conclusion
6. Be concise but thorough`;

const buildPrompt = (question, chunks) => {
  const contextText = chunks
    .map(
      (c, i) =>
        `[Chunk ${i + 1}, Page ${c.pageNumber || "?"}] (relevance: ${(c.score * 100).toFixed(1)}%)\n${c.text}`
    )
    .join("\n\n---\n\n");

  return `Context from uploaded documents:\n\n${contextText}\n\n---\n\nUser Question: ${question}\n\nProvide a thorough answer with citations:`;
};

const streamAnswer = async (question, chunks, onToken, onComplete) => {
  const startTime = Date.now();
  const prompt = buildPrompt(question, chunks);

  logger.info({
    event: "llm_start",
    model: "gpt-4o-mini",
    chunksUsed: chunks.length,
    promptLength: prompt.length,
  });

  const stream = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: prompt },
    ],
    stream: true,
    temperature: 0.2,  // low temp = more grounded, less hallucination
    max_tokens: 1500,
  });

  let fullResponse = "";

  for await (const chunk of stream) {
    const token = chunk.choices[0]?.delta?.content || "";
    if (token) {
      fullResponse += token;
      onToken(token);
    }
  }

  const elapsed = Date.now() - startTime;

  logger.info({
    event: "llm_complete",
    latencyMs: elapsed,
    responseLength: fullResponse.length,
    chunksUsed: chunks.length,
  });

  onComplete(fullResponse);
  return fullResponse;
};

module.exports = { streamAnswer, buildPrompt };