import { useEffect, useState } from "react";
import {
  ShieldCheck, AlertTriangle, XCircle, Loader2,
  RefreshCw, CheckCircle2, MinusCircle, Zap,
} from "lucide-react";
import { getCacheStats, getEvalStats, runPromptComparison } from "../services/api";

const VerdictBadge = ({ verdict }) => {
  const map = {
    grounded:     { color: "bg-green-100 text-green-700",  icon: CheckCircle2, label: "Grounded"     },
    partial:      { color: "bg-amber-100 text-amber-700",  icon: MinusCircle,  label: "Partial"      },
    hallucinated: { color: "bg-red-100 text-red-700",      icon: XCircle,      label: "Hallucinated" },
    eval_failed:  { color: "bg-gray-100 text-gray-500",    icon: MinusCircle,  label: "Eval failed"  },
  };
  const cfg = map[verdict] || map.eval_failed;
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium
      px-2 py-0.5 rounded-full ${cfg.color}`}
    >
      <Icon size={11} />
      {cfg.label}
    </span>
  );
};

const ScoreBar = ({ score }) => {
  const pct = score != null ? Math.round(score * 100) : 0;
  const bar = pct >= 80 ? "bg-green-500" : pct >= 50 ? "bg-amber-500" : "bg-red-500";
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${bar}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs font-medium text-gray-600 w-8 text-right">
        {score != null ? `${pct}%` : "—"}
      </span>
    </div>
  );
};

const StatCard = ({ label, value, sub, icon: Icon, color = "blue" }) => {
  const c = {
    blue:   "bg-blue-50 text-blue-600 text-blue-400",
    green:  "bg-green-50 text-green-600 text-green-400",
    amber:  "bg-amber-50 text-amber-600 text-amber-400",
    red:    "bg-red-50 text-red-600 text-red-400",
    purple: "bg-purple-50 text-purple-600 text-purple-400",
  }[color] || "bg-blue-50 text-blue-600 text-blue-400";

  const [bg, text, iconColor] = c.split(" ");

  return (
    <div className={`${bg} rounded-2xl p-4`}>
      <div className="flex items-start justify-between mb-3">
        <span className="text-xs font-medium text-gray-500">{label}</span>
        <Icon size={16} className={iconColor} />
      </div>
      <p className={`text-2xl font-semibold ${text}`}>{value ?? "—"}</p>
      {sub && <p className="text-xs text-gray-400 mt-1">{sub}</p>}
    </div>
  );
};

const CacheStatsPanel = ({ cacheStats }) => (
  <div className="bg-purple-50 border border-purple-100 rounded-2xl p-4">
    <div className="flex items-center justify-between mb-3">
      <p className="text-xs font-semibold text-purple-700 uppercase tracking-wide">
        Caching layer — {cacheStats.backend}
      </p>
      {cacheStats.redis?.connected && (
        <span className="text-xs bg-purple-100 text-purple-600 px-2 py-0.5 rounded-full">
          {cacheStats.redis.usedMemory} · {cacheStats.redis.totalKeys} keys
        </span>
      )}
    </div>
    <div className="grid grid-cols-2 gap-3">
      {[
        { key: "retrieval", label: "Retrieval cache", ttl: cacheStats.ttls?.retrievalSeconds },
        { key: "response",  label: "Response cache",  ttl: cacheStats.ttls?.responseSeconds  },
      ].map(({ key, label, ttl }) => (
        <div key={key} className="bg-white rounded-xl p-3 border border-purple-100">
          <p className="text-xs font-medium text-gray-600 mb-1">{label}</p>
          <p className="text-xl font-semibold text-purple-600">
            {cacheStats.stats[key].hitRate}
          </p>
          <p className="text-xs text-gray-400">hit rate</p>
          <div className="flex gap-3 mt-1.5 text-xs">
            <span className="text-green-600">{cacheStats.stats[key].hits} hits</span>
            <span className="text-gray-400">{cacheStats.stats[key].misses} misses</span>
          </div>
          {ttl && (
            <p className="text-xs text-gray-300 mt-1">TTL: {ttl / 60} min</p>
          )}
        </div>
      ))}
    </div>
    <div className="mt-3 space-y-1 text-xs text-purple-500">
      <div className="flex gap-2">
        <Zap size={11} className="shrink-0 mt-0.5" />
        <span>Retrieval cache skips Pinecone vector search for repeated questions</span>
      </div>
      <div className="flex gap-2">
        <Zap size={11} className="shrink-0 mt-0.5" />
        <span>Response cache skips LLM entirely — serves answer in milliseconds</span>
      </div>
    </div>
  </div>
);

export default function EvalDashboard({ document }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [expandedRow, setExpandedRow] = useState(null);
  const [cacheStats, setCacheStats] = useState(null);
  const [compareQ, setCompareQ] = useState("");
  const [comparing, setComparing] = useState(false);
  const [compareResult, setCompareResult] = useState(null);

  const docId = document._id || document.id;

  const load = () => {
    setLoading(true);
    setError(null);
    Promise.all([
      getEvalStats(docId),
      getCacheStats().catch(() => ({ data: null })),
    ])
      .then(([evalRes, cacheRes]) => {
        setData(evalRes.data);
        setCacheStats(cacheRes?.data || null);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [docId]);

  const handleCompare = async () => {
    if (!compareQ.trim()) return;
    setComparing(true);
    setCompareResult(null);
    try {
      const { data: result } = await runPromptComparison(docId, compareQ);
      setCompareResult(result);
    } catch (err) {
      console.error(err);
    } finally {
      setComparing(false);
    }
  };

  if (loading) return (
    <div className="flex items-center justify-center py-20">
      <Loader2 className="animate-spin text-blue-400" size={28} />
    </div>
  );

  if (error) return (
    <div className="p-6">
      <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-600">
        Failed to load: {error}
      </div>
    </div>
  );

  const noData = !data || data.totalQueries === 0;

  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-gray-800">Evaluation Dashboard</h2>
          {!noData && (
            <p className="text-xs text-gray-400 mt-0.5">
              {data.totalEvaluated} of {data.totalQueries} queries evaluated
            </p>
          )}
        </div>
        <button
          onClick={load}
          className="flex items-center gap-1.5 text-xs text-blue-500
            hover:text-blue-700 bg-blue-50 hover:bg-blue-100 px-3 py-1.5
            rounded-lg transition-colors"
        >
          <RefreshCw size={12} />
          Refresh
        </button>
      </div>

      {/* Cache stats — always show */}
      {cacheStats && <CacheStatsPanel cacheStats={cacheStats} />}

      {noData ? (
        <div className="flex flex-col items-center justify-center py-12
          text-gray-400 gap-3"
        >
          <ShieldCheck size={44} className="opacity-20" />
          <p className="text-sm font-medium">No evaluations yet</p>
          <p className="text-xs text-gray-300 text-center max-w-xs">
            Ask questions in the Chat tab — each answer is automatically
            evaluated for faithfulness and grounding.
          </p>
        </div>
      ) : (
        <>
          {/* Stat cards */}
          <div className="grid grid-cols-2 gap-3">
            <StatCard
              label="Avg faithfulness"
              value={data.avgFaithfulness != null
                ? `${Math.round(data.avgFaithfulness * 100)}%`
                : "Pending"
              }
              sub="How grounded the answers are"
              icon={ShieldCheck}
              color={
                data.avgFaithfulness == null ? "blue"
                : data.avgFaithfulness >= 0.8 ? "green"
                : data.avgFaithfulness >= 0.5 ? "amber"
                : "red"
              }
            />
            <StatCard
              label="Citation coverage"
              value={data.avgCitationCoverage != null
                ? `${Math.round(data.avgCitationCoverage * 100)}%`
                : "—"
              }
              sub="Sentences with citations"
              icon={CheckCircle2}
              color={
                data.avgCitationCoverage == null ? "blue"
                : data.avgCitationCoverage >= 0.8 ? "green"
                : data.avgCitationCoverage >= 0.5 ? "amber"
                : "red"
              }
            />
            <StatCard
              label="Total queries"
              value={data.totalQueries}
              sub={`${data.totalEvaluated} scored`}
              icon={ShieldCheck}
              color="blue"
            />
            <StatCard
              label="Hallucinations"
              value={data.verdictCounts?.hallucinated ?? 0}
              sub={`${data.verdictCounts?.grounded ?? 0} grounded · ${data.verdictCounts?.partial ?? 0} partial`}
              icon={AlertTriangle}
              color={(data.verdictCounts?.hallucinated ?? 0) > 0 ? "red" : "green"}
            />
          </div>

          {/* Verdict breakdown */}
          {Object.keys(data.verdictCounts || {}).length > 0 && (
            <div className="bg-gray-50 rounded-2xl p-4">
              <p className="text-xs font-semibold text-gray-500 uppercase
                tracking-wide mb-3"
              >
                Verdict breakdown
              </p>
              <div className="space-y-2">
                {Object.entries(data.verdictCounts).map(([verdict, count]) => (
                  <div key={verdict} className="flex items-center gap-3">
                    <VerdictBadge verdict={verdict} />
                    <div className="flex-1 h-1.5 bg-gray-200 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          verdict === "grounded" ? "bg-green-500"
                          : verdict === "partial" ? "bg-amber-500"
                          : "bg-red-500"
                        }`}
                        style={{ width: `${(count / data.totalEvaluated) * 100}%` }}
                      />
                    </div>
                    <span className="text-xs text-gray-500 w-6 text-right">
                      {count}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Per-question results */}
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase
              tracking-wide mb-3"
            >
              Per-question breakdown
            </p>
            <div className="space-y-2">
              {data.results.map((r, i) => (
                <div
                  key={r.id}
                  className="border border-gray-100 rounded-xl overflow-hidden"
                >
                  <div
                    className="flex items-center gap-3 p-3 cursor-pointer
                      hover:bg-gray-50 transition-colors"
                    onClick={() => setExpandedRow(expandedRow === i ? null : i)}
                  >
                    <span className="text-xs text-gray-300 w-4 shrink-0">
                      {i + 1}
                    </span>
                    <p className="flex-1 text-sm text-gray-700 line-clamp-1 min-w-0">
                      {r.question}
                    </p>
                    <div className="flex items-center gap-2 shrink-0">
                      {r.verdict && <VerdictBadge verdict={r.verdict} />}
                      {expandedRow === i
                        ? <XCircle size={14} className="text-gray-300" />
                        : <CheckCircle2 size={14} className="text-gray-300" />
                      }
                    </div>
                  </div>

                  {expandedRow === i && (
                    <div className="border-t border-gray-100 p-3
                      space-y-3 bg-white"
                    >
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <p className="text-xs text-gray-400 mb-1">
                            Faithfulness
                          </p>
                          <ScoreBar score={r.faithfulness} />
                        </div>
                        <div>
                          <p className="text-xs text-gray-400 mb-1">
                            Citation coverage
                          </p>
                          <ScoreBar score={r.citationCoverage} />
                        </div>
                      </div>

                      {r.hallucinated?.length > 0 && (
                        <div className="bg-red-50 border border-red-100
                          rounded-lg p-3"
                        >
                          <p className="text-xs font-semibold text-red-600
                            mb-2 flex items-center gap-1"
                          >
                            <AlertTriangle size={11} />
                            Hallucinated claims ({r.hallucinated.length})
                          </p>
                          <ul className="space-y-1">
                            {r.hallucinated.map((claim, j) => (
                              <li key={j} className="text-xs text-red-500
                                flex gap-2"
                              >
                                <span className="shrink-0">•</span>
                                <span>{claim}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {r.totalLatencyMs && (
                        <p className="text-xs text-gray-300">
                          Latency: {r.totalLatencyMs}ms ·{" "}
                          {new Date(r.createdAt).toLocaleString()}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Prompt comparison */}
      <div className="border border-gray-100 rounded-2xl p-4 space-y-3">
        <div>
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
            Prompt comparison (bonus)
          </p>
          <p className="text-xs text-gray-400 mt-1">
            Run the same question through two different prompts and compare grounding.
          </p>
        </div>

        <div className="flex gap-2">
          <input
            value={compareQ}
            onChange={(e) => setCompareQ(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleCompare()}
            placeholder="Enter a question to compare prompts..."
            className="flex-1 text-sm border border-gray-200 rounded-xl px-3
              py-2 focus:outline-none focus:ring-2 focus:ring-blue-100
              focus:border-blue-400"
          />
          <button
            onClick={handleCompare}
            disabled={!compareQ.trim() || comparing}
            className="bg-blue-600 hover:bg-blue-700 disabled:bg-gray-200
              disabled:text-gray-400 text-white text-sm px-4 py-2 rounded-xl
              transition-colors shrink-0 flex items-center gap-2"
          >
            {comparing && <Loader2 size={14} className="animate-spin" />}
            Compare
          </button>
        </div>

        {compareResult && (
          <div className="space-y-3 pt-1">
            <div className="bg-green-50 border border-green-200 rounded-xl
              p-3 text-sm text-green-700 font-medium text-center"
            >
              Prompt {compareResult.winner} wins — {compareResult.summary?.winner}
            </div>

            <div className="grid grid-cols-2 gap-3">
              {["A", "B"].map((label) => {
                const r = label === "A"
                  ? compareResult.results.promptA
                  : compareResult.results.promptB;
                const isWinner = compareResult.winner === label;
                return (
                  <div
                    key={label}
                    className={`rounded-xl border p-3 space-y-2
                      ${isWinner
                        ? "border-green-200 bg-green-50"
                        : "border-gray-100 bg-gray-50"
                      }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className={`text-xs font-bold px-2 py-0.5
                        rounded-full
                        ${isWinner
                          ? "bg-green-100 text-green-700"
                          : "bg-gray-200 text-gray-500"
                        }`}
                      >
                        Prompt {label} {isWinner ? "✓" : ""}
                      </span>
                      <span className={`text-xs font-semibold
                        ${(r.eval.faithfulness_score ?? 0) >= 0.8
                          ? "text-green-600"
                          : (r.eval.faithfulness_score ?? 0) >= 0.5
                          ? "text-amber-600"
                          : "text-red-500"
                        }`}
                      >
                        {r.eval.faithfulness_score != null
                          ? `${Math.round(r.eval.faithfulness_score * 100)}%`
                          : "—"
                        }
                      </span>
                    </div>
                    <VerdictBadge verdict={r.eval.verdict} />
                    <p className="text-xs text-gray-600 leading-relaxed line-clamp-6">
                      {r.answer}
                    </p>
                    {r.eval.hallucinated_claims?.length > 0 && (
                      <p className="text-xs text-red-500">
                        {r.eval.hallucinated_claims.length} hallucinated claim(s)
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <details className="text-xs text-gray-400 cursor-pointer">
              <summary className="hover:text-gray-600 select-none">
                View prompts used
              </summary>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {["A", "B"].map((label) => (
                  <div key={label} className="bg-gray-50 rounded-lg p-2">
                    <p className="font-medium text-gray-500 mb-1">
                      Prompt {label}
                    </p>
                    <p className="whitespace-pre-wrap text-gray-400
                      leading-relaxed"
                    >
                      {compareResult.prompts?.[label]}
                    </p>
                  </div>
                ))}
              </div>
            </details>
          </div>
        )}
      </div>
    </div>
  );
}