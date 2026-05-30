const logger = require("../config/logger");

const errorHandler = (err, req, res, next) => {
  logger.error({
    event: "unhandled_error",
    message: err.message,
    stack: err.stack,
    path: req.path,
    method: req.method,
  });

  res.status(err.status || 500).json({
    error: err.message || "Internal Server Error",
    ...(process.env.NODE_ENV === "development" && { stack: err.stack }),
  });
};

module.exports = errorHandler;