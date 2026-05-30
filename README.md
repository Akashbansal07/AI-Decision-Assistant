# RAG Decision Support System

> A production-grade AI https://file+.vscode-resource.vscode-cdn.net/Users/akashbansalhrygmail.com/Desktop/AI-Decision/README.md#rag-pipelinesystem that helps users make informed decisions by querying uploaded documents using Retrieval-Augmented Generation (RAG), semantic caching, and automated evaluation.

---

## Table of Contents

- [DemoVideo](#demovideo)
- [Overview](#overview)
- [Architecture](#architecture)
- [Tech Stack](#tech-stack)
- [Features](#features)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [API Reference](#api-reference)
- [RAG Pipeline](#rag-pipeline)
- [Caching Layer](#caching-layer)
- [Evaluation System](#evaluation-system)
- [Observability & Logging](#observability--logging)
- [Tradeoffs & Design Decisions](#tradeoffs--design-decisions)

---

## DemoVideo

https://www.loom.com/share/94076d2689184e59bf79d0724e6008bf

https://www.loom.com/share/658ab877aa384de4942aff631ac5e768


---

## Overview

This system allows users to upload PDF or text documents and ask natural language questions against them. The backend retrieves semantically relevant chunks using vector search, injects them as context into a large language model, and streams grounded answers back to the user with source citations.

Built with the MERN stack (MongoDB, Express, React, Node.js), the system integrates Pinecone for vector storage, Redis for multi-layer caching, and OpenAI for both embeddings and generation.

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        React Frontend                           │
│         Upload Zone · Chat Interface · Eval Dashboard          │
└───────────────────────────┬─────────────────────────────────────┘
                            │ HTTP / SSE
┌───────────────────────────▼─────────────────────────────────────┐
│                     Express.js API                              │
│     /upload · /query/stream · /history · /cache/stats          │
├─────────────────────────────────────────────────────────────────┤
│                  Middleware Layer                                │
│     CORS · Helmet · requestLogger · errorHandler               │
└──────┬──────────────────────┬────────────────────┬─────────────┘
       │                      │                    │
┌──────▼──────┐   ┌───────────▼──────┐   ┌────────▼────────┐
│   MongoDB   │   │  Redis Cache     │   │    Pinecone      │
│  Documents  │   │  Semantic Cache  │   │  Vector Index    │
│  Chunks     │   │  Retrieval Cache │   │  1536-dim Dense  │
│  ChatHistory│   │  TTL: 30-60 min  │   │  Cosine Metric   │
└─────────────┘   └──────────────────┘   └─────────────────┘
                            │
┌───────────────────────────▼─────────────────────────────────────┐
│                    OpenAI API                                    │
│   text-embedding-3-small (embeddings) · gpt-4o-mini (LLM)      │
└─────────────────────────────────────────────────────────────────┘
```

### Request Flow

```
User Question
    │
    ├─► Embed question (text-embedding-3-small)
    │
    ├─► Semantic cache lookup (cosine similarity > 0.80)
    │       └─ HIT → stream cached answer (skip Pinecone + LLM)
    │
    ├─► Retrieval cache lookup (exact normalized match)
    │       └─ HIT → skip Pinecone vector search
    │
    ├─► Pinecone vector search (top-k = 10)
    │
    ├─► MongoDB full-text fetch (by pineconeId)
    │       └─ Pinecone metadata is truncated; MongoDB stores full text
    │
    ├─► Build RAG prompt (context + question)
    │
    ├─► Stream GPT-4o-mini response via SSE
    │
    ├─► Store in semantic cache (embedding + answer)
    │
    └─► Async: save chat history + run faithfulness evaluation
```

---

## Tech Stack

| Layer | Technology | Reason |
|---|---|---|
| Frontend | React + Vite + Tailwind CSS | Fast dev server, utility-first styling |
| Backend | Node.js + Express 5 | Non-blocking I/O, native SSE support |
| Database | MongoDB Atlas | Flexible schema, stores chunks + history |
| Vector DB | Pinecone (Serverless) | Purpose-built ANN search, free tier |
| Cache | Redis (local) | Persistent semantic + retrieval cache |
| Embeddings | OpenAI text-embedding-3-small | 1536 dims, $0.02/1M tokens |
| LLM | OpenAI gpt-4o-mini | Streaming, low cost, strong instruction following |
| Logging | Winston | Structured JSON, multiple transports |

---

## Features

- **Document Upload** — PDF and TXT files up to 50MB, processed in-browser with progress tracking
- **Recursive Chunking** — splits on paragraph → sentence → word boundaries, 500-token target with 50-token overlap
- **Vector Embeddings** — `text-embedding-3-small`, batched in groups of 100 with embedding cache
- **Pinecone Verification** — verify chunk storage after upload, view sample chunks with match scores
- **Streaming Chat** — token-by-token SSE streaming with real-time citation display
- **Semantic Cache** — cosine similarity against cached embeddings, threshold 0.88, skips LLM entirely
- **Retrieval Cache** — exact query match skips Pinecone vector search
- **Chat History** — all sessions stored in MongoDB, restorable from UI
- **Faithfulness Evaluation** — second LLM call scores every answer 0-1, detects hallucinated claims
- **Citation Coverage** — instant metric counting cited sentences, no extra API call
- **Prompt Comparison** — run same question through two prompts, scores both with faithfulness eval
- **Eval Dashboard** — per-question breakdown, verdict distribution, cache hit rates

---

## Project Structure

```
rag-decision-system/
├── client/                         # React frontend
│   ├── src/
│   │   ├── components/
│   │   │   ├── ChatInterface.jsx   # Chat UI, streaming, citations, history, eval tabs
│   │   │   ├── DocumentList.jsx    # Document cards, Pinecone verify, chunk viewer
│   │   │   ├── EvalDashboard.jsx   # Faithfulness scores, cache stats, prompt comparison
│   │   │   └── UploadZone.jsx      # Drag-drop upload with progress
│   │   ├── services/
│   │   │   └── api.js              # Axios + fetch SSE client
│   │   └── App.jsx
│   └── .env                        # VITE_API_URL
│
└── server/                         # Express backend
    ├── index.js                    # App entry, middleware, routes
    ├── logs/                       # Winston log files
    │   ├── combined.log
    │   ├── error.log
    │   └── observability.log
    └── src/
        ├── config/
        │   ├── db.js               # MongoDB connection
        │   ├── logger.js           # Winston configuration
        │   └── pinecone.js         # Pinecone client
        ├── controllers/
        │   ├── uploadController.js
        │   ├── queryController.js
        │   └── historyController.js
        ├── middleware/
        │   ├── requestLogger.js    # Per-request latency logging
        │   └── errorHandler.js     # Global error handler
        ├── models/
        │   ├── Document.js
        │   ├── Chunk.js
        │   └── ChatHistory.js      # Includes evaluation sub-schema
        ├── routes/
        │   ├── upload.js
        │   ├── query.js
        │   └── history.js
        └── services/
            ├── chunkerService.js   # Recursive character splitting
            ├── embeddingService.js # OpenAI embeddings + cache
            ├── retrieverService.js # Pinecone vector search
            ├── pineconeService.js  # Upsert, verify, fetch
            ├── llmService.js       # GPT streaming + prompt builder
            ├── evaluationService.js # Faithfulness + citation coverage
            └── cacheService.js     # Redis semantic + retrieval cache
```

---

## Getting Started

### Prerequisites

- Node.js 18+
- MongoDB Atlas account (free tier)
- Pinecone account (free Starter plan)
- OpenAI API key
- Redis (local)

### Installation

```bash
# Clone the repo
git clone https://github.com/your-username/rag-decision-system.git
cd rag-decision-system

# Install server dependencies
cd server && npm install

# Install client dependencies
cd ../client && npm install
```

### Redis Setup (macOS)

```bash
brew install redis
brew services start redis
redis-cli ping   # should return PONG

# Enable persistence across restarts
redis-cli config set appendonly yes
```

### Pinecone Index Setup

1. Go to [app.pinecone.io](https://app.pinecone.io) → Create Index
2. Name: `rag-documents`
3. Dimensions: `1536`
4. Metric: `cosine`
5. Capacity: Serverless → AWS → us-east-1

### Running the Application

```bash
# Terminal 1 — backend
cd server && npm run dev

# Terminal 2 — frontend
cd client && npm run dev
```

Frontend: `http://localhost:5173`
Backend: `http://localhost:8000`

---

## Environment Variables

### `server/.env`

```env
PORT=8000
MONGO_URI=mongodb+srv://<user>:<pass>@cluster.mongodb.net/rag_db
OPENAI_API_KEY=sk-...
PINECONE_API_KEY=pcsk_...
PINECONE_INDEX_NAME=rag-documents
REDIS_URL=redis://localhost:6379
TOP_K_CHUNKS=10
NODE_ENV=development
```

### `client/.env`

```env
VITE_API_URL=http://localhost:8000/api
```

---

## API Reference

### Upload

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/upload` | Upload and process PDF/TXT |
| GET | `/api/upload/documents` | List all documents |
| GET | `/api/upload/verify/:docId` | Verify Pinecone storage |
| GET | `/api/upload/chunks/:docId` | Paginated chunk viewer |

### Query

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/query/stream` | SSE streaming RAG query |
| GET | `/api/query/history/:docId` | Chat history for document |

### History & Evaluation

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/history/:docId` | Paginated history with document info |
| GET | `/api/history/stats/:docId` | Avg latency, top scores |
| GET | `/api/history/eval/:docId` | Faithfulness scores, verdict breakdown |
| POST | `/api/history/compare/:docId` | Prompt A vs B comparison |
| DELETE | `/api/history/:id` | Delete history entry |

### Monitoring

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | Health check |
| GET | `/api/cache/stats` | Redis hit rates, memory usage |

---

## RAG Pipeline

### Chunking Strategy — Recursive Character Splitting

Text is split using a separator hierarchy — only moving to a smaller separator when the chunk exceeds the target size:

```
Priority: \n\n → \n → ". " → "? " → "! " → "; " → ", " → " "
Target:    500 tokens
Overlap:   50 tokens (last 40 words prepended to next chunk)
```

This ensures chunks never cut mid-sentence and respect natural document structure. The overlap prevents answers from being truncated at chunk boundaries.

### Embedding Model

`text-embedding-3-small` — 1536 dimensions, $0.02 per million tokens. Chosen over `text-embedding-3-large` (5× cost, marginal accuracy gain for structured document Q&A).

### Retrieval

Cosine similarity search in Pinecone returns top-10 chunks by default (configurable via `TOP_K_CHUNKS` env var). Pinecone returns chunk IDs and scores — full text is fetched from MongoDB to avoid the 40KB metadata limit.

### Prompt Construction

```
System: Expert decision support assistant. Answer ONLY from context.
        Cite sources as [Chunk X, Page Y]. Structure: Summary → Evidence → Risks → Conclusion.

User:   Context:
        [Chunk 1, Page 2] (relevance: 48.1%)
        AlphaTech Industries...

        [Chunk 2, Page 5] (relevance: 40.8%)
        ...

        Question: Should I invest in AlphaTech?
```

Temperature is set to `0.2` — low enough to keep answers grounded in context, high enough to produce readable prose.

---

## Caching Layer

Two independent cache types implemented in Redis:

### Retrieval Cache

- **Key:** `retrieval:{documentId}:{normalized question}`
- **Stores:** Top-k chunks returned by Pinecone
- **TTL:** 1 hour
- **Hit condition:** Exact normalized question match
- **Benefit:** Skips Pinecone vector search (~200-400ms)

### Semantic Response Cache

- **Key:** `semantic_index:{documentId}` + `semantic_entry:{documentId}:{entryId}`
- **Stores:** Question embedding + full LLM answer
- **TTL:** 30 minutes (index: 60 minutes)
- **Hit condition:** Cosine similarity of query embedding vs cached embeddings ≥ 0.88
- **Benefit:** Skips LLM entirely (~3-8 seconds, ~$0.001 per query)
- **Accuracy guarantee:** Each document has its own cache namespace — cross-document contamination is impossible

```
"tell me about AlphaTech"   similarity to cached = 1.00 → HIT ✅
"details of AlphaTech"      similarity to cached = 0.91 → HIT ✅
"details of GreenVolt"      similarity to cached = 0.29 → MISS ✅ (correct fresh answer)
```

---

## Evaluation System

### Faithfulness Score

After every LLM response, a second `gpt-4o-mini` call evaluates grounding:

```
Input:  retrieved chunks + generated answer
Output: {
  faithfulness_score: 0.0 - 1.0,
  verdict: "grounded" | "partial" | "hallucinated",
  supported_claims: [...],
  hallucinated_claims: [...]
}
```

Runs asynchronously after the response is streamed — never adds latency to the user experience. Results appear in the Eval Dashboard tab.

### Citation Coverage

Instant metric — no extra API call. Counts sentences containing `[Chunk X]` or `[Page Y]` citation markers:

```
citation_coverage = cited_sentences / total_sentences
```

### Verdict Thresholds

| Score | Verdict |
|---|---|
| ≥ 0.80 | grounded |
| ≥ 0.50 | partial |
| < 0.50 | hallucinated |

### Prompt Comparison (Bonus)

`POST /api/history/compare/:docId` runs the same question through two system prompts — a structured citation-enforcing prompt vs a casual prompt — scores both with the faithfulness evaluator, and returns the winner.

---

## Observability & Logging

### Log Files

```
server/logs/
├── combined.log        All events
├── error.log           Errors only
└── observability.log   Structured pipeline events only
```

### Structured Events Logged

```
chunking_complete     → totalChunks, avgTokensPerChunk, strategy, elapsedMs
embedding_complete    → total, cacheHits, apiCalls, latencyMs
retrieval             → namespace, topK, returned, topScore, latencyMs
llm_start             → model, chunksUsed, promptLength
llm_complete          → latencyMs, responseLength
semantic_cache_hit    → similarity, cachedQuestion
semantic_cache_miss   → bestScore, threshold
query_complete        → totalLatencyMs, fromRetrievalCache
faithfulness_eval     → score, verdict, hallucinated count
eval_complete         → faithfulness, citationCoverage
request_out           → method, path, statusCode, latencyMs
```

### Queryable Metrics via API

```bash
# Average latency + scores across all queries
GET /api/history/stats/:docId

# Faithfulness scores + verdict breakdown
GET /api/history/eval/:docId

# Redis cache hit rates + memory usage
GET /api/cache/stats
```

---

## Tradeoffs & Design Decisions

### Pinecone vs MongoDB Vector Search

Pinecone was chosen over MongoDB's native `$vectorSearch` for dedicated ANN (Approximate Nearest Neighbor) performance. MongoDB vector search uses brute-force cosine at small scale and becomes slower as the dataset grows. Pinecone uses HNSW graph traversal — faster at scale with purpose-built infrastructure. Tradeoff: one additional managed service to maintain.

### Pinecone for Ranking, MongoDB for Content

Pinecone metadata has a 40KB per-vector limit. Storing full chunk text in metadata risks hitting this limit and slows upsert operations. The correct pattern is to use Pinecone as a ranking index (returns IDs and scores) and MongoDB as the content store (returns full text by ID). This adds one MongoDB query per request (~10ms) but eliminates truncation issues entirely.

### text-embedding-3-small vs text-embedding-3-large

`text-embedding-3-small` costs $0.02/1M tokens vs $0.13/1M for `large` — 6.5× cheaper with marginal accuracy difference for structured document Q&A. For a demo system processing short corporate reports, small is sufficient.

### gpt-4o-mini vs gpt-4o

`gpt-4o-mini` chosen for cost efficiency (~$0.001 per query vs ~$0.01 for gpt-4o). With `temperature=0.2` and a well-structured RAG prompt, mini produces grounded, citation-rich answers. Upgrade to gpt-4o for complex multi-document reasoning.

### Semantic Cache Threshold: 0.80

Empirically tuned from production logs. At 0.92, same-company rephrasing ("details of AlphaTech" vs "tell me about AlphaTech") scores 0.91 and misses. At 075, risk of cross-topic false hits increases. 0.80 correctly separates same-topic variations (0.90+) from different-topic questions (0.29-0.38).

### Recursive Chunking vs Fixed-Size

Fixed-size chunking cuts mid-sentence. Recursive splitting tries `\n\n` first (paragraph), then `\n`, then sentence endings — only using smaller separators when needed. Result: chunks that end at natural language boundaries, improving retrieval precision. No performance cost at ingest time.

### In-memory Evaluation (Async)

Faithfulness evaluation runs after the SSE stream ends via `setImmediate`. The user never waits for the evaluation — they see the answer immediately. The Eval Dashboard is a separate view populated asynchronously. This is the correct UX pattern for expensive async operations.

### Redis Persistence

`appendonly yes` enabled so semantic cache survives server restarts. Cache hit rate compounds over time — the more questions asked, the higher the hit rate becomes. Without persistence, every restart starts from zero.

---


