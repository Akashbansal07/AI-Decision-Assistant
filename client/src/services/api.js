import axios from "axios";

const BASE = import.meta.env.VITE_API_URL || "http://localhost:8000/api";

const api = axios.create({ baseURL: BASE });

export const uploadDocument = (formData, onProgress) =>
  api.post("/upload", formData, {
    headers: { "Content-Type": "multipart/form-data" },
    onUploadProgress: (e) =>
      onProgress(Math.round((e.loaded * 100) / e.total)),
  });

export const getDocuments = () => api.get("/upload/documents");

export const verifyDocument = (docId) =>
  api.get(`/upload/verify/${docId}`);

export const getChunks = (docId, page = 1) =>
  api.get(`/upload/chunks/${docId}?page=${page}&limit=20`);

export const getChatHistory = (docId) =>
  api.get(`/query/history/${docId}`);

export const getCacheStats = () =>
  api.get("/cache/stats");

export const getEvalStats = (docId) =>
  api.get(`/history/eval/${docId}`);

export const runPromptComparison = (docId, question) =>
  api.post(`/history/compare/${docId}`, { question });

export const streamQuery = (question, documentId, sessionId, callbacks) => {
  const { onCitations, onToken, onDone, onError } = callbacks;

  fetch(`${BASE}/query/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question, documentId, sessionId }),
  })
    .then(async (res) => {
      if (!res.ok) {
        onError?.("Server error: " + res.status);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop();

        let event = null;
        for (const line of lines) {
          if (line.startsWith("event: ")) {
            event = line.slice(7).trim();
          } else if (line.startsWith("data: ")) {
            try {
              const data = JSON.parse(line.slice(6));
              if (event === "citations") onCitations?.(data);
              else if (event === "token")    onToken?.(data.token);
              else if (event === "done")     onDone?.(data);
              else if (event === "error")    onError?.(data.message);
            } catch (_) {}
            event = null;
          }
        }
      }
    })
    .catch((err) => onError?.(err.message));
};