const express = require("express");
const {
  getDocumentHistory,
  getSessionHistory,
  deleteHistory,
  getDocumentStats,
  getEvalStats,
} = require("../controllers/historyController");

const router = express.Router();

router.get("/eval/:documentId", getEvalStats);
router.get("/stats/:documentId", getDocumentStats);
router.get("/session/:sessionId", getSessionHistory);
router.get("/:documentId", getDocumentHistory);
router.delete("/:id", deleteHistory);

module.exports = router;