const express = require("express");
const multer = require("multer");
const { uploadDocument, getDocuments, verifyDocument, getChunks } = require("../controllers/uploadController");

const router = express.Router();

// Memory storage — buffer passed directly to pdf-parse (no disk I/O)
// Tradeoff: fine for files <50MB; for larger files switch to disk + stream
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype === "application/pdf" || file.mimetype === "text/plain") {
      cb(null, true);
    } else {
      cb(new Error("Only PDF and text files are allowed"));
    }
  },
});

router.post("/", upload.single("file"), uploadDocument);
router.get("/documents", getDocuments);
router.get("/verify/:docId", verifyDocument);
router.get("/chunks/:docId", getChunks);

module.exports = router;