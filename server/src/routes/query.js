const express = require("express");
const { queryStream, getHistory } = require("../controllers/queryController");

const router = express.Router();

router.post("/stream", queryStream);
router.get("/history/:documentId", getHistory);

module.exports = router;