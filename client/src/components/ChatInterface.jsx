import { useState, useRef, useEffect } from "react";
import {
  Send, Loader2, FileText, Zap, Clock,
  Target, History, MessageSquare, ChevronDown,
  ChevronUp, ShieldCheck,
} from "lucide-react";
import { streamQuery, getChatHistory } from "../services/api";
import EvalDashboard from "./EvalDashboard";

const CitationCard = ({ chunk, index, expanded, onToggle }) => (
  <div
    className="border border-blue-100 rounded-xl overflow-hidden
      cursor-pointer hover:border-blue-300 transition-colors"
    onClick={onToggle}
  >
    <div className="flex items-center justify-between px-3 py-2 bg-blue-50">
      <div className="flex items-center gap-2">
        <span className="text-xs font-bold text-blue-700 bg-blue-100
          px-1.5 py-0.5 rounded"
        >
          [{index + 1}]
        </span>
        <span className="text-xs text-blue-600 font-medium">
          Page {chunk.pageNumber ?? "?"}
        </span>
        <span className="text-xs text-blue-400">
          {(chunk.score * 100).toFixed(1)}% match
        </span>
      </div>
      {expanded
        ? <ChevronUp size={13} className="text-blue-400" />
        : <ChevronDown size={13} className="text-blue-400" />
      }
    </div>
    {expanded && (
      <div className="px-3 py-2.5 bg-white border-t border-blue-50">
        <p className="text-xs text-gray-600 leading-relaxed">{chunk.text}</p>
      </div>
    )}
  </div>
);

const MetaBadge = ({ icon: Icon, label, value, color = "gray" }) => {
  const colors = {
    gray:   "bg-gray-100 text-gray-500",
    blue:   "bg-blue-50 text-blue-600",
    green:  "bg-green-50 text-green-600",
    amber:  "bg-amber-50 text-amber-600",
    purple: "bg-purple-50 text-purple-600",
  };
  return (
    <div className={`flex items-center gap-1 text-xs px-2 py-1 rounded-lg
      ${colors[color] || colors.gray}`}
    >
      <Icon size={11} />
      <span>{label}: <strong>{value}</strong></span>
    </div>
  );
};

const SimpleMarkdown = ({ text }) => {
  if (!text) return <span className="animate-pulse">▋</span>;
  return (
    <div className="space-y-1">
      {text.split("\n").map((line, i) => {
        if (!line.trim()) return <div key={i} className="h-2" />;

        const rendered = line.split(/(\*\*[^*]+\*\*)/g).map((part, j) =>
          part.startsWith("**") && part.endsWith("**")
            ? <strong key={j} className="font-semibold">{part.slice(2, -2)}</strong>
            : part
        );

        if (line.trim().startsWith("- ") || line.trim().startsWith("• "))
          return (
            <div key={i} className="flex gap-2">
              <span className="text-blue-400 mt-0.5 shrink-0">•</span>
              <span>{rendered}</span>
            </div>
          );

        if (line.startsWith("### "))
          return (
            <p key={i} className="font-semibold text-gray-800 mt-2">
              {line.replace(/^###\s*/, "")}
            </p>
          );

        if (line.startsWith("## "))
          return (
            <p key={i} className="font-semibold text-gray-900 mt-2">
              {line.replace(/^##\s*/, "")}
            </p>
          );

        return <p key={i} className="leading-relaxed">{rendered}</p>;
      })}
    </div>
  );
};

const Message = ({ msg }) => {
  const isUser = msg.role === "user";
  const [expandedCitations, setExpandedCitations] = useState({});
  const toggleCitation = (i) =>
    setExpandedCitations((prev) => ({ ...prev, [i]: !prev[i] }));

  return (
    <div className={`flex flex-col ${isUser ? "items-end" : "items-start"} gap-2`}>
      {/* Bubble */}
      <div className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed
        ${isUser
          ? "bg-blue-600 text-white rounded-br-sm"
          : "bg-white border border-gray-200 text-gray-800 rounded-bl-sm shadow-sm"
        }`}
      >
        {isUser
          ? msg.content
          : <SimpleMarkdown text={msg.content} />
        }
        {msg.streaming && !msg.content && (
          <span className="inline-block w-2 h-4 bg-blue-400
            animate-pulse rounded-sm ml-1"
          />
        )}
      </div>

      {/* Streaming indicator */}
      {msg.streaming && msg.content && (
        <div className="flex items-center gap-1.5 text-xs text-blue-400 px-1">
          <Loader2 size={11} className="animate-spin" />
          Generating...
        </div>
      )}

      {/* Citations */}
      {msg.citations?.length > 0 && (
        <div className="max-w-[85%] w-full space-y-1.5">
          <p className="text-xs font-medium text-gray-400 px-1 uppercase tracking-wide">
            {msg.citations.length} source{msg.citations.length !== 1 ? "s" : ""} used
          </p>
          {msg.citations.map((c, i) => (
            <CitationCard
              key={c.id || i}
              chunk={c}
              index={i}
              expanded={!!expandedCitations[i]}
              onToggle={() => toggleCitation(i)}
            />
          ))}
        </div>
      )}

      {/* Metadata badges */}
      {msg.metadata && !msg.streaming && (
        <div className="flex gap-1.5 flex-wrap px-1">

          {/* Full semantic cache hit */}
          {msg.metadata.fromCache && (
            <div className="flex items-center gap-1 text-xs px-2 py-1
              rounded-lg bg-purple-50 text-purple-600 font-medium"
            >
              <Zap size={11} />
              <span>
                Semantic cache
                {msg.metadata.similarity
                  ? ` · ${(msg.metadata.similarity * 100).toFixed(0)}% similar`
                  : ""
                }
              </span>
            </div>
          )}

          {/* Retrieval cache hit but LLM ran fresh */}
          {msg.metadata.fromRetrievalCache && !msg.metadata.fromCache && (
            <div className="flex items-center gap-1 text-xs px-2 py-1
              rounded-lg bg-purple-50 text-purple-600"
            >
              <Zap size={11} />
              <span>Retrieval cached</span>
            </div>
          )}

          {/* Cached question label */}
          {msg.metadata.cachedQuestion && (
            <div className="flex items-center gap-1 text-xs px-2 py-1
              rounded-lg bg-gray-50 text-gray-400 italic"
            >
              <span>
                matched: "{msg.metadata.cachedQuestion.slice(0, 40)}
                {msg.metadata.cachedQuestion.length > 40 ? "..." : ""}"
              </span>
            </div>
          )}

          {/* Match score */}
          <MetaBadge
            icon={Target}
            label="Match"
            value={`${(msg.metadata.topScore * 100).toFixed(0)}%`}
            color={msg.metadata.topScore > 0.7 ? "green" : "amber"}
          />

          {/* Retrieval latency */}
          <MetaBadge
            icon={Zap}
            label="Retrieval"
            value={
              msg.metadata.fromRetrievalCache || msg.metadata.fromCache
                ? "cached"
                : `${msg.metadata.retrievalLatencyMs}ms`
            }
            color={
              msg.metadata.fromRetrievalCache || msg.metadata.fromCache
                ? "green" : "blue"
            }
          />

          {/* LLM latency */}
          <MetaBadge
            icon={Clock}
            label="LLM"
            value={
              msg.metadata.fromCache
                ? "cached"
                : `${msg.metadata.llmLatencyMs}ms`
            }
            color={msg.metadata.fromCache ? "green" : "blue"}
          />

          {/* Chunks count */}
          <MetaBadge
            icon={FileText}
            label="Chunks"
            value={msg.metadata.chunksRetrieved}
            color="gray"
          />
        </div>
      )}
    </div>
  );
};

const HistoryPanel = ({ documentId, onRestore }) => {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getChatHistory(documentId)
      .then((r) => setHistory(r.data.history || []))
      .finally(() => setLoading(false));
  }, [documentId]);

  if (loading) return (
    <div className="flex-1 flex items-center justify-center py-16">
      <Loader2 className="animate-spin text-blue-400" size={24} />
    </div>
  );

  if (!history.length) return (
    <div className="flex-1 flex flex-col items-center justify-center
      text-gray-400 gap-2 py-16"
    >
      <History size={36} className="opacity-30" />
      <p className="text-sm">No history yet</p>
      <p className="text-xs text-gray-300">Ask questions in the Chat tab</p>
    </div>
  );

  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-2">
      <p className="text-xs text-gray-400 uppercase tracking-wide
        font-medium mb-3"
      >
        {history.length} past conversation{history.length !== 1 ? "s" : ""} — click to restore
      </p>
      {history.map((h) => (
        <div
          key={h._id}
          onClick={() => onRestore(h)}
          className="border border-gray-100 rounded-xl p-3
            hover:border-blue-200 hover:bg-blue-50 transition-all
            cursor-pointer group"
        >
          <p className="text-sm font-medium text-gray-700 line-clamp-1
            group-hover:text-blue-700 mb-1"
          >
            {h.question}
          </p>
          <p className="text-xs text-gray-400 line-clamp-2
            leading-relaxed mb-2"
          >
            {h.answer}
          </p>
          <div className="flex items-center justify-between">
            <span className="text-xs text-gray-300">
              {new Date(h.createdAt).toLocaleString()}
            </span>
            <div className="flex gap-1.5">
              {h.metadata?.topScore && (
                <span className="bg-green-50 text-green-600 px-1.5
                  py-0.5 rounded text-xs"
                >
                  {(h.metadata.topScore * 100).toFixed(0)}% match
                </span>
              )}
              {h.metadata?.totalLatencyMs && (
                <span className="bg-gray-100 text-gray-500 px-1.5
                  py-0.5 rounded text-xs"
                >
                  {h.metadata.totalLatencyMs}ms
                </span>
              )}
              {h.evaluation?.faithfulness?.verdict && (
                <span className={`px-1.5 py-0.5 rounded text-xs font-medium
                  ${h.evaluation.faithfulness.verdict === "grounded"
                    ? "bg-green-50 text-green-600"
                    : h.evaluation.faithfulness.verdict === "partial"
                    ? "bg-amber-50 text-amber-600"
                    : "bg-red-50 text-red-500"
                  }`}
                >
                  {h.evaluation.faithfulness.verdict}
                </span>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};

const TABS = [
  { key: "chat",    icon: MessageSquare, label: "Chat"    },
  { key: "history", icon: History,       label: "History" },
  { key: "eval",    icon: ShieldCheck,   label: "Eval"    },
];

export default function ChatInterface({ document }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [sessionId] = useState(() => crypto.randomUUID());
  const [tab, setTab] = useState("chat");
  const bottomRef = useRef(null);
  const inputRef = useRef(null);
  const textareaRef = useRef(null);

  const docId = document._id || document.id;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    setMessages([{
      id: "welcome",
      role: "assistant",
      content: `I've loaded **${document.originalName}** (${document.totalChunks} chunks, ${document.totalPages} pages). Ask me anything about this document and I'll provide grounded answers with citations.`,
    }]);
    setTab("chat");
    setInput("");
  }, [docId]);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "42px";
      textareaRef.current.style.height =
        Math.min(textareaRef.current.scrollHeight, 120) + "px";
    }
  }, [input]);

  const sendMessage = async () => {
    const q = input.trim();
    if (!q || streaming) return;
    if (!docId) {
      console.error("Missing documentId:", document);
      return;
    }

    const userMsg = { id: Date.now(), role: "user", content: q };
    const assistantId = Date.now() + 1;
    const assistantMsg = {
      id: assistantId,
      role: "assistant",
      content: "",
      citations: [],
      streaming: true,
    };

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setInput("");
    setStreaming(true);

    streamQuery(q, docId, sessionId, {
      onCitations: ({ chunks, fromCache }) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, citations: chunks } : m
          )
        );
      },
      onToken: (token) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, content: m.content + token }
              : m
          )
        );
        bottomRef.current?.scrollIntoView({ behavior: "smooth" });
      },
      onDone: ({ metadata, fromCache, similarity, cachedQuestion }) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  streaming: false,
                  metadata: {
                    ...metadata,
                    // merge top-level cache fields into metadata
                    fromCache: metadata?.fromCache || fromCache,
                    similarity: metadata?.similarity || similarity,
                    cachedQuestion: metadata?.cachedQuestion || cachedQuestion,
                  },
                }
              : m
          )
        );
        setStreaming(false);
        inputRef.current?.focus();
      },
      onError: (err) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  content: `Something went wrong: ${err}`,
                  streaming: false,
                }
              : m
          )
        );
        setStreaming(false);
      },
    });
  };

  const restoreFromHistory = (h) => {
    setMessages([
      {
        id: "restored",
        role: "assistant",
        content: `Showing restored conversation from ${new Date(h.createdAt).toLocaleDateString()}. Ask a new question anytime.`,
      },
      { id: h._id + "_q", role: "user", content: h.question },
      {
        id: h._id + "_a",
        role: "assistant",
        content: h.answer,
        citations: h.citations?.map((c) => ({
          id: c.chunkId,
          score: c.score,
          text: c.text,
          pageNumber: c.pageNumber,
        })) || [],
        metadata: h.metadata,
      },
    ]);
    setTab("chat");
  };

  return (
    <div className="flex flex-col h-full bg-gray-50 rounded-2xl border
      border-gray-200 overflow-hidden"
    >
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-4 py-3
        flex items-center gap-3"
      >
        <div className="w-8 h-8 bg-blue-100 rounded-lg flex items-center
          justify-center shrink-0"
        >
          <FileText size={16} className="text-blue-600" />
        </div>

        <div className="min-w-0 flex-1">
          <p className="font-medium text-sm text-gray-800 truncate">
            {document.originalName}
          </p>
          <p className="text-xs text-gray-400">
            {document.totalChunks} chunks · {document.totalPages} pages
          </p>
        </div>

        {/* Tabs */}
        <div className="flex bg-gray-100 rounded-xl p-1 gap-0.5 shrink-0">
          {TABS.map(({ key, icon: Icon, label }) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg
                text-xs font-medium transition-all
                ${tab === key
                  ? "bg-white text-blue-600 shadow-sm"
                  : "text-gray-500 hover:text-gray-700"
                }`}
            >
              <Icon size={13} />
              {label}
            </button>
          ))}
        </div>

        {streaming && (
          <div className="flex items-center gap-1.5 text-xs
            text-blue-500 shrink-0"
          >
            <Loader2 size={12} className="animate-spin" />
            Generating
          </div>
        )}
      </div>

      {/* History tab */}
      {tab === "history" && (
        <HistoryPanel
          documentId={docId}
          onRestore={restoreFromHistory}
        />
      )}

      {/* Eval tab */}
      {tab === "eval" && (
        <EvalDashboard document={document} />
      )}

      {/* Chat tab */}
      {tab === "chat" && (
        <>
          <div className="flex-1 overflow-y-auto px-4 py-5 space-y-5">
            {messages.map((msg) => (
              <Message key={msg.id} msg={msg} />
            ))}
            <div ref={bottomRef} />
          </div>

          {/* Suggested questions */}
          {messages.length === 1 && (
            <div className="px-4 pb-3 flex flex-wrap gap-2">
              {[
                "Summarise this document",
                "What are the key risks?",
                "What are the main conclusions?",
              ].map((q) => (
                <button
                  key={q}
                  onClick={() => {
                    setInput(q);
                    inputRef.current?.focus();
                  }}
                  className="text-xs bg-white border border-gray-200
                    hover:border-blue-300 hover:text-blue-600 text-gray-500
                    px-3 py-1.5 rounded-xl transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          {/* Input */}
          <div className="bg-white border-t border-gray-200 p-3">
            <div className="flex gap-2 items-end bg-gray-50 rounded-2xl
              border border-gray-200 focus-within:border-blue-400
              focus-within:ring-2 focus-within:ring-blue-100
              transition-all px-3 py-2"
            >
              <textarea
                ref={(el) => {
                  inputRef.current = el;
                  textareaRef.current = el;
                }}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
                placeholder="Ask a question about this document..."
                disabled={streaming}
                rows={1}
                className="flex-1 resize-none bg-transparent text-sm
                  text-gray-800 placeholder-gray-400 focus:outline-none
                  disabled:opacity-50"
                style={{ minHeight: "24px", maxHeight: "120px" }}
              />
              <button
                onClick={sendMessage}
                disabled={!input.trim() || streaming}
                className="bg-blue-600 hover:bg-blue-700 disabled:bg-gray-200
                  disabled:text-gray-400 text-white rounded-xl p-2
                  transition-colors shrink-0 mb-0.5"
              >
                {streaming
                  ? <Loader2 size={16} className="animate-spin" />
                  : <Send size={16} />
                }
              </button>
            </div>
            <p className="text-xs text-gray-400 mt-1.5 px-1">
              Enter to send · Shift+Enter for newline
            </p>
          </div>
        </>
      )}
    </div>
  );
}