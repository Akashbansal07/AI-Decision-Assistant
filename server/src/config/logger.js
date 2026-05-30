const winston = require("winston");
const path = require("path");
const fs = require("fs");

// Ensure logs dir exists
const logsDir = path.join(__dirname, "../../logs");
if (!fs.existsSync(logsDir)) fs.mkdirSync(logsDir, { recursive: true });

// Custom format for observability events
const observabilityFormat = winston.format.printf(({ level, message, timestamp, ...meta }) => {
  const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : "";
  return `${level}: ${typeof message === "object" ? JSON.stringify(message) : message}${metaStr} {"timestamp":"${timestamp}"}`;
});

const logger = winston.createLogger({
  level: process.env.NODE_ENV === "production" ? "info" : "debug",
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  transports: [
    // Console — human readable
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.timestamp(),
        observabilityFormat
      ),
    }),

    // All logs
    new winston.transports.File({
      filename: path.join(logsDir, "combined.log"),
      maxsize: 5 * 1024 * 1024, // 5MB
      maxFiles: 3,
    }),

    // Errors only
    new winston.transports.File({
      filename: path.join(logsDir, "error.log"),
      level: "error",
      maxsize: 5 * 1024 * 1024,
      maxFiles: 3,
    }),

    // Observability events only (retrieval, llm, query metrics)
    new winston.transports.File({
      filename: path.join(logsDir, "observability.log"),
      level: "info",
      maxsize: 10 * 1024 * 1024,
      maxFiles: 5,
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.json(),
        winston.format((info) => {
          // Only log structured observability events
          const obsEvents = [
            "retrieval",
            "retrieval_complete",
            "llm_start",
            "llm_complete",
            "query_complete",
            "history_fetch",
            "history_delete",
            "upload_complete",
          ];
          const msg = typeof info.message === "object" ? info.message : {};
          if (obsEvents.includes(msg.event)) return info;
          return false; // skip non-observability logs
        })()
      ),
    }),
  ],
});

// Helper methods for structured observability logging
logger.retrieval = (data) => logger.info({ event: "retrieval", ...data });
logger.llmStart = (data) => logger.info({ event: "llm_start", ...data });
logger.llmComplete = (data) => logger.info({ event: "llm_complete", ...data });
logger.queryComplete = (data) => logger.info({ event: "query_complete", ...data });

module.exports = logger;