const OpenAI = require("openai");
const logger = require("../config/logger");

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const FAITHFULNESS_PROMPT = `You are an evaluation system that checks if an AI answer is grounded in the provided context.

Given:
- CONTEXT: retrieved document chunks
- ANSWER: the AI-generated response

Your job is to evaluate faithfulness — does every factual claim in the answer appear in the context?

Score from 0.0 to 1.0:
- 1.0 = every claim is directly supported by context
- 0.7 = most claims supported, minor unsupported details
- 0.5 = half the claims are supported
- 0.0 = answer ignores context entirely / hallucinated

Respond ONLY with valid JSON, no markdown backticks:
{
  "faithfulness_score": 0.0,
  "reasoning": "brief explanation",
  "hallucinated_claims": ["claim1"],
  "supported_claims": ["claim1"],
  "verdict": "grounded"
}

verdict must be one of: grounded, partial, hallucinated`;

const evaluateFaithfulness = async (question, answer, chunks) => {
  const startTime = Date.now();
  try {
    const contextText = chunks
      .map((c, i) => `[Chunk ${i + 1}]: ${c.text}`)
      .join("\n\n");

    const response = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [
        { role: "system", content: FAITHFULNESS_PROMPT },
        {
          role: "user",
          content: `CONTEXT:\n${contextText}\n\nQUESTION: ${question}\n\nANSWER: ${answer}`,
        },
      ],
      temperature: 0,
      max_tokens: 500,
    });

    const raw = response.choices[0]?.message?.content?.trim();
    const cleaned = raw.replace(/```json|```/g, "").trim();
    const result = JSON.parse(cleaned);
    const latency = Date.now() - startTime;

    logger.info({
      event: "faithfulness_eval",
      score: result.faithfulness_score,
      verdict: result.verdict,
      hallucinated: result.hallucinated_claims?.length ?? 0,
      latencyMs: latency,
    });

    return { ...result, latencyMs: latency };
  } catch (err) {
    logger.error(`Faithfulness eval failed: ${err.message}`);
    return {
      faithfulness_score: null,
      verdict: "eval_failed",
      reasoning: err.message,
      hallucinated_claims: [],
      supported_claims: [],
      latencyMs: Date.now() - startTime,
    };
  }
};

const evaluateCitationCoverage = (answer) => {
  const sentences = answer
    .split(/[.!?]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 20);

  if (!sentences.length) return { score: 0, cited: 0, total: 0 };

  const citationPattern = /\[Chunk\s*\d+|Page\s*\d+|\[\d+\]/i;
  const cited = sentences.filter((s) => citationPattern.test(s)).length;
  const score = Math.round((cited / sentences.length) * 100) / 100;

  return { score, cited, total: sentences.length };
};

const comparePrompts = async (question, chunks, promptA, promptB) => {
  const contextText = chunks
    .map((c, i) => `[Chunk ${i + 1}]: ${c.text}`)
    .join("\n\n");

  const userMessage = `Context:\n${contextText}\n\nQuestion: ${question}`;

  const [resA, resB] = await Promise.all([
    openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [
        { role: "system", content: promptA },
        { role: "user", content: userMessage },
      ],
      temperature: 0.2,
      max_tokens: 800,
    }),
    openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [
        { role: "system", content: promptB },
        { role: "user", content: userMessage },
      ],
      temperature: 0.2,
      max_tokens: 800,
    }),
  ]);

  const answerA = resA.choices[0]?.message?.content || "";
  const answerB = resB.choices[0]?.message?.content || "";

  const [evalA, evalB] = await Promise.all([
    evaluateFaithfulness(question, answerA, chunks),
    evaluateFaithfulness(question, answerB, chunks),
  ]);

  logger.info({
    event: "prompt_comparison",
    question,
    scoreA: evalA.faithfulness_score,
    scoreB: evalB.faithfulness_score,
    winner: evalA.faithfulness_score >= evalB.faithfulness_score ? "A" : "B",
  });

  return {
    promptA: { answer: answerA, eval: evalA },
    promptB: { answer: answerB, eval: evalB },
    winner: evalA.faithfulness_score >= evalB.faithfulness_score ? "A" : "B",
  };
};

module.exports = { evaluateFaithfulness, evaluateCitationCoverage, comparePrompts };