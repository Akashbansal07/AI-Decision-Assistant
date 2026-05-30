require("dotenv").config();
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const connectDB = require("./src/config/db");
const logger = require("./src/config/logger");
const errorHandler = require("./src/middleware/errorHandler");
const requestLogger = require("./src/middleware/requestLogger");
const { connectPinecone } = require("./src/config/pinecone");
const { connectRedis, getCacheStats } = require("./src/services/cacheService");

const uploadRoutes  = require("./src/routes/upload");
const queryRoutes   = require("./src/routes/query");
const historyRoutes = require("./src/routes/history");

const app = express();

// CORS first
app.use(cors({
  origin: ["http://localhost:3000", "http://localhost:5173"],
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
}));

app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(express.json());
app.use(morgan("combined", {
  stream: { write: (msg) => logger.http(msg.trim()) },
}));
app.use(requestLogger);

// Connect all services
connectDB();
connectPinecone().catch((err) => {
  logger.error("Failed to connect Pinecone", err);
  process.exit(1);
});
connectRedis();

// Routes
app.use("/api/upload",  uploadRoutes);
app.use("/api/query",   queryRoutes);
app.use("/api/history", historyRoutes);

// Health check
app.get("/api/health", (req, res) =>
  res.json({ status: "ok", ts: new Date() })
);

// Cache stats
app.get("/api/cache/debug/:documentId", async (req, res) => {
    const { getCacheStats } = require("./src/services/cacheService");
    const Redis = require("ioredis");
    const client = new Redis(process.env.REDIS_URL || "redis://localhost:6379");
  
    const indexKey = `semantic_index:${req.params.documentId}`;
    const indexRaw = await client.get(indexKey);
    const entryIds = indexRaw ? JSON.parse(indexRaw) : [];
  
    const entries = [];
    for (const id of entryIds) {
      const raw = await client.get(`semantic_entry:${req.params.documentId}:${id}`);
      if (raw) {
        const entry = JSON.parse(raw);
        entries.push({
          id,
          question: entry.question,
          embeddingLength: entry.embedding?.length,
          embeddingType: typeof entry.embedding?.[0],
          firstFewValues: entry.embedding?.slice(0, 3),
        });
      }
    }
  
    await client.quit();
    res.json({ indexKey, entryCount: entryIds.length, entries });
  });

// Error handler — last
app.use(errorHandler);

const PORT = process.env.PORT || 8000;
app.listen(PORT, () => logger.info(`Server running on port ${PORT}`));