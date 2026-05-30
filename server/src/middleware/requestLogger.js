const logger = require("../config/logger");

const requestLogger = (req, res, next) => {
  const startTime = Date.now();

  logger.debug({
    event: "request_in",
    method: req.method,
    path: req.path,
    query: Object.keys(req.query).length ? req.query : undefined,
    ip: req.ip,
    userAgent: req.get("user-agent"),
  });

  res.on("finish", () => {
    const latencyMs = Date.now() - startTime;
    const level = res.statusCode >= 500 ? "error"
      : res.statusCode >= 400 ? "warn"
      : "info";

    logger[level]({
      event: "request_out",
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      latencyMs,
      contentLength: res.get("content-length") || 0,
    });
  });

  next();
};

module.exports = requestLogger;