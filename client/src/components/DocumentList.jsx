import { useEffect, useState } from "react";
import { FileText, ShieldCheck, ChevronDown, ChevronUp, Loader2, MessageSquare, AlertTriangle } from "lucide-react";
import { getDocuments, verifyDocument, getChunks } from "../services/api";

const StatusBadge = ({ status }) => {
  const map = {
    completed: "bg-green-100 text-green-700",
    processing: "bg-yellow-100 text-yellow-700",
    failed: "bg-red-100 text-red-700",
  };
  return (
    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${map[status] || "bg-gray-100 text-gray-600"}`}>
      {status}
    </span>
  );
};

const VerificationPanel = ({ docId }) => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    verifyDocument(docId)
      .then((r) => { setData(r.data); setLoading(false); })
      .catch((err) => { setError(err.message); setLoading(false); });
  }, [docId]);

  if (loading) return (
    <div className="p-6 text-center">
      <Loader2 className="animate-spin inline text-blue-400" size={20} />
      <p className="text-xs text-gray-400 mt-2">Checking Pinecone...</p>
    </div>
  );

  if (error) return (
    <div className="p-4">
      <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-xs text-red-600">
        Failed to verify: {error}
      </div>
    </div>
  );

  const { pinecone, sampleChunks, document: doc } = data;

  return (
    <div className="p-4 space-y-4">
      <div className={`rounded-xl p-3 ${pinecone.verified
        ? "bg-green-50 border border-green-200"
        : "bg-red-50 border border-red-200"}`}
      >
        <div className="flex items-center gap-2 mb-2">
          <ShieldCheck size={16} className={pinecone.verified ? "text-green-600" : "text-red-500"} />
          <span className="font-medium text-sm">
            {pinecone.verified ? "Pinecone verified ✓" : "Verification mismatch"}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2 text-xs text-gray-600">
          <div>Expected: <strong>{pinecone.expectedCount}</strong></div>
          <div>Stored: <strong>{pinecone.storedCount}</strong></div>
          <div>Total index: <strong>{pinecone.indexTotalVectors ?? "—"}</strong></div>
        </div>
        <div className="text-xs text-gray-400 mt-1">
          Namespace: <span className="font-mono">{pinecone.namespace}</span>
        </div>
        {pinecone.note && (
          <div className="flex items-start gap-1.5 mt-2 text-xs text-amber-600 italic">
            <AlertTriangle size={12} className="mt-0.5 shrink-0" />
            {pinecone.note}
          </div>
        )}
      </div>

      {doc && (
        <div className="grid grid-cols-3 gap-2 text-xs text-gray-500 bg-gray-50 rounded-lg p-2">
          <div>Chunks: <strong className="text-gray-700">{doc.totalChunks}</strong></div>
          <div>Pages: <strong className="text-gray-700">{doc.totalPages}</strong></div>
          <div>Status: <strong className="text-gray-700">{doc.status}</strong></div>
        </div>
      )}

      <div>
        <p className="text-xs font-semibold text-gray-500 mb-2 uppercase tracking-wide">
          Sample chunks from Pinecone
        </p>
        {sampleChunks?.length === 0 ? (
          <div className="text-xs text-gray-400 text-center py-3">
            No sample chunks returned
          </div>
        ) : (
          <div className="space-y-2">
            {sampleChunks?.map((c, i) => (
              <div key={i} className="bg-gray-50 border border-gray-100 rounded-lg p-3 text-xs">
                <div className="flex justify-between text-gray-400 mb-1">
                  <span className="font-mono truncate max-w-[200px]">{c.id}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    {c.score !== undefined && (
                      <span className="text-blue-500">{(c.score * 100).toFixed(1)}%</span>
                    )}
                    <span>Page {c.page ?? "?"}</span>
                  </div>
                </div>
                <p className="text-gray-700 leading-relaxed">{c.text}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

const ChunksPanel = ({ docId }) => {
  const [chunks, setChunks] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState({});

  const toggleChunk = (id) =>
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));

  const load = async (p) => {
    setLoading(true);
    try {
      const { data } = await getChunks(docId, p);
      setChunks(data.chunks);
      setTotalPages(data.totalPages);
      setTotal(data.total);
      setExpanded({});
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(page); }, [page]);

  return (
    <div className="p-4 space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs text-gray-400">
          Showing {chunks.length} of <strong>{total}</strong> chunks
        </span>
        <div className="flex gap-2">
          <button
            onClick={() => {
              const allIds = chunks.reduce((acc, c) => ({ ...acc, [c._id]: true }), {});
              setExpanded(allIds);
            }}
            className="text-xs text-blue-500 hover:text-blue-700 transition-colors"
          >
            Expand all
          </button>
          <span className="text-gray-300">·</span>
          <button
            onClick={() => setExpanded({})}
            className="text-xs text-blue-500 hover:text-blue-700 transition-colors"
          >
            Collapse all
          </button>
        </div>
      </div>

      {loading ? (
        <div className="text-center py-6">
          <Loader2 className="animate-spin inline text-blue-400" size={20} />
        </div>
      ) : chunks.length === 0 ? (
        <div className="text-center text-gray-400 text-xs py-6">No chunks found</div>
      ) : (
        chunks.map((c) => {
          const isExpanded = expanded[c._id];
          return (
            <div
              key={c._id}
              className="border border-gray-100 rounded-lg overflow-hidden hover:border-gray-200 transition-colors"
            >
              {/* Chunk header */}
              <div
                className="flex items-center justify-between px-3 py-2.5 bg-gray-50 cursor-pointer hover:bg-gray-100 transition-colors"
                onClick={() => toggleChunk(c._id)}
              >
                <div className="flex items-center gap-3">
                  <span className="text-xs font-semibold text-gray-600">
                    Chunk #{c.chunkIndex}
                  </span>
                  <span className="text-xs text-gray-400">Page {c.pageNumber}</span>
                  <span className="text-xs text-gray-400">{c.tokenCount} tokens</span>
                </div>
                <div className="flex items-center gap-2">
                  {!isExpanded && (
                    <span className="text-xs text-gray-400 max-w-[200px] truncate hidden sm:block">
                      {c.text.slice(0, 60)}...
                    </span>
                  )}
                  {isExpanded
                    ? <ChevronUp size={14} className="text-gray-400 shrink-0" />
                    : <ChevronDown size={14} className="text-gray-400 shrink-0" />
                  }
                </div>
              </div>

              {/* Full text */}
              {isExpanded && (
                <div className="px-3 py-3 border-t border-gray-100">
                  <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">
                    {c.text}
                  </p>
                  <div className="mt-3 pt-2 border-t border-gray-50 flex items-center justify-between">
                    <span className="text-xs font-mono text-gray-300 truncate">
                      {c.pineconeId}
                    </span>
                    <button
                      onClick={() => navigator.clipboard.writeText(c.text)}
                      className="text-xs text-blue-400 hover:text-blue-600 transition-colors shrink-0 ml-2"
                    >
                      Copy
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })
      )}

      {totalPages > 1 && (
        <div className="flex justify-between items-center pt-2 border-t border-gray-100">
          <button
            disabled={page === 1}
            onClick={() => setPage((p) => p - 1)}
            className="text-sm text-blue-600 disabled:text-gray-300 hover:text-blue-700 transition-colors"
          >
            ← Prev
          </button>
          <span className="text-xs text-gray-400">
            Page {page} of {totalPages}
          </span>
          <button
            disabled={page === totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="text-sm text-blue-600 disabled:text-gray-300 hover:text-blue-700 transition-colors"
          >
            Next →
          </button>
        </div>
      )}
    </div>
  );
};

export default function DocumentList({ refreshTrigger, onSelectDocument }) {
  const [docs, setDocs] = useState([]);
  const [expanded, setExpanded] = useState({});
  const [activeTab, setActiveTab] = useState({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    getDocuments()
      .then((r) => setDocs(r.data.documents))
      .finally(() => setLoading(false));
  }, [refreshTrigger]);

  const toggleDoc = (id) =>
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));

  const setTab = (id, tab) =>
    setActiveTab((prev) => ({ ...prev, [id]: tab }));

  if (loading) return (
    <div className="text-center py-12">
      <Loader2 className="animate-spin inline text-blue-400" size={24} />
    </div>
  );

  if (!docs.length) return (
    <div className="text-center text-gray-400 py-12">
      <FileText size={40} className="mx-auto mb-2 opacity-40" />
      <p>No documents uploaded yet</p>
    </div>
  );

  return (
    <div className="space-y-3">
      {docs.map((doc) => (
        <div
          key={doc._id}
          className="border border-gray-200 rounded-2xl overflow-hidden bg-white shadow-sm"
        >
          {/* Header */}
          <div
            className="flex items-center justify-between p-4 cursor-pointer hover:bg-gray-50 transition-colors"
            onClick={() => toggleDoc(doc._id)}
          >
            <div className="flex items-center gap-3 min-w-0">
              <FileText size={20} className="text-blue-500 shrink-0" />
              <div className="min-w-0">
                <p className="font-medium text-gray-800 text-sm truncate">
                  {doc.originalName}
                </p>
                <p className="text-xs text-gray-400">
                  {doc.totalChunks} chunks · {doc.totalPages} pages · {(doc.fileSize / 1024).toFixed(1)} KB
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <StatusBadge status={doc.status} />
              {doc.status === "completed" && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectDocument?.(doc);
                  }}
                  className="flex items-center gap-1.5 text-xs bg-blue-50 hover:bg-blue-100
                    text-blue-600 px-3 py-1.5 rounded-lg font-medium transition-colors"
                >
                  <MessageSquare size={13} />
                  Chat
                </button>
              )}
              {expanded[doc._id]
                ? <ChevronUp size={16} className="text-gray-400" />
                : <ChevronDown size={16} className="text-gray-400" />
              }
            </div>
          </div>

          {/* Expanded panel */}
          {expanded[doc._id] && (
            <div className="border-t border-gray-100">
              <div className="flex border-b border-gray-100">
                {["verify", "chunks"].map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setTab(doc._id, tab)}
                    className={`flex-1 py-2.5 text-sm font-medium capitalize transition-colors
                      ${(activeTab[doc._id] || "verify") === tab
                        ? "border-b-2 border-blue-500 text-blue-600"
                        : "text-gray-500 hover:text-gray-700"
                      }`}
                  >
                    {tab === "verify" ? "Pinecone Verify" : "View Chunks"}
                  </button>
                ))}
              </div>

              {(activeTab[doc._id] || "verify") === "verify" ? (
                <VerificationPanel docId={doc._id} />
              ) : (
                <ChunksPanel docId={doc._id} />
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}