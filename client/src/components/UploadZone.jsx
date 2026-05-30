import { useState, useCallback } from "react";
import { Upload, FileText, Loader2, CheckCircle2, XCircle } from "lucide-react";
import { uploadDocument } from "../services/api";

export default function UploadZone({ onUploadSuccess }) {
  const [dragging, setDragging] = useState(false);
  const [file, setFile] = useState(null);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState("idle"); // idle | uploading | success | error
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  const handleFile = useCallback((f) => {
    if (!f) return;
    if (f.type !== "application/pdf" && f.type !== "text/plain") {
      setError("Only PDF or .txt files allowed");
      return;
    }
    setFile(f);
    setError("");
    setStatus("idle");
  }, []);

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    setDragging(false);
    handleFile(e.dataTransfer.files[0]);
  }, [handleFile]);

  const handleUpload = async () => {
    if (!file) return;
    setStatus("uploading");
    setProgress(0);
    setError("");

    try {
      const form = new FormData();
      form.append("file", file);
      const { data } = await uploadDocument(form, setProgress);
      setResult(data.document);
      setStatus("success");
      onUploadSuccess?.(data.document);
    } catch (err) {
      setError(err.response?.data?.error || "Upload failed");
      setStatus("error");
    }
  };

  const reset = () => {
    setFile(null);
    setProgress(0);
    setStatus("idle");
    setResult(null);
    setError("");
  };

  return (
    <div className="w-full max-w-2xl mx-auto">
      {/* Drop zone */}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => status === "idle" && document.getElementById("file-input").click()}
        className={`relative border-2 border-dashed rounded-2xl p-10 text-center cursor-pointer transition-all duration-200
          ${dragging ? "border-blue-500 bg-blue-50" : "border-gray-300 hover:border-blue-400 hover:bg-gray-50"}
          ${status === "success" ? "border-green-400 bg-green-50 cursor-default" : ""}
          ${status === "error" ? "border-red-400 bg-red-50" : ""}`}
      >
        <input
          id="file-input"
          type="file"
          accept=".pdf,.txt"
          className="hidden"
          onChange={(e) => handleFile(e.target.files[0])}
        />

        {status === "idle" && (
          <>
            <Upload className="mx-auto mb-3 text-gray-400" size={40} />
            <p className="text-lg font-medium text-gray-700">
              {file ? file.name : "Drop your PDF here"}
            </p>
            <p className="text-sm text-gray-400 mt-1">
              {file ? `${(file.size / 1024).toFixed(1)} KB` : "or click to browse · PDF / TXT up to 50MB"}
            </p>
          </>
        )}

        {status === "uploading" && (
          <div className="space-y-4">
            <Loader2 className="mx-auto text-blue-500 animate-spin" size={40} />
            <p className="font-medium text-blue-700">Processing {file?.name}</p>
            <div className="w-full bg-blue-100 rounded-full h-2">
              <div
                className="bg-blue-500 h-2 rounded-full transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="text-sm text-blue-500">{progress}% uploaded</p>
          </div>
        )}

        {status === "success" && result && (
          <div className="space-y-3">
            <CheckCircle2 className="mx-auto text-green-500" size={40} />
            <p className="font-semibold text-green-700">{result.filename}</p>
            <div className="flex justify-center gap-6 text-sm text-green-600">
              <span>{result.totalPages} pages</span>
              <span>{result.totalChunks} chunks</span>
              <span>{result.processingTimeMs}ms</span>
            </div>
          </div>
        )}

        {status === "error" && (
          <div className="space-y-2">
            <XCircle className="mx-auto text-red-500" size={40} />
            <p className="text-red-600 font-medium">{error}</p>
          </div>
        )}
      </div>

      {/* Action buttons */}
      <div className="flex gap-3 mt-4">
        {file && status === "idle" && (
          <button
            onClick={handleUpload}
            className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-medium py-2.5 px-6 rounded-xl transition-colors"
          >
            Upload & Process
          </button>
        )}
        {(status === "success" || status === "error") && (
          <button
            onClick={reset}
            className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 font-medium py-2.5 px-6 rounded-xl transition-colors"
          >
            Upload another
          </button>
        )}
      </div>
    </div>
  );
}