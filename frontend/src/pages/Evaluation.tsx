import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Bar, BarChart, CartesianGrid, Legend, Line, LineChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { TrendingUp, History, ChevronDown, Trash2 } from "lucide-react";
import { ErrorBox, Notice, Spinner, Stat } from "../components/ui";
import { useAsync } from "../hooks/useAsync";
import { api } from "../services/api";
import { EvalResult, EvaluationHistoryResponse, SavedSearchEvaluation } from "../types";
import { COLORS, fmt } from "../utils/format";
import { getChartTheme } from "../utils/chartTheme";
import { useTheme } from "../contexts/ThemeContext";

export default function Evaluation() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedSessionId = Number(searchParams.get("sessionId")) || null;
  const requestedEvaluationId = Number(searchParams.get("evaluationId")) || null;
  const [selectedId, setSelectedId] = useState<number | null>(requestedEvaluationId);
  const [menuOpen, setMenuOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const chart = getChartTheme(isDark);

  const historyRes = useAsync(
    () => api.get<EvaluationHistoryResponse>("/evaluation/history").then((r) => r.data),
    []
  );

  useEffect(() => {
    const evaluations = historyRes.data?.evaluations ?? [];
    if (!evaluations.length) return;
    const wanted = requestedEvaluationId
      ? evaluations.find((item) => item.id === requestedEvaluationId)
      : requestedSessionId
        ? evaluations.find((item) => item.session_id === requestedSessionId)
        : null;
    if (wanted) setSelectedId(wanted.id);
    else if (!selectedId || !evaluations.some((item) => item.id === selectedId)) {
      setSelectedId(evaluations[0].id);
    }
  }, [historyRes.data, requestedSessionId, requestedEvaluationId, selectedId]);

  const selected: SavedSearchEvaluation | null =
    historyRes.data?.evaluations.find((item) => item.id === selectedId) ?? null;
  const r: EvalResult | null = selected?.result ?? null;
  const first = r?.summary[0] ?? null;
  const last = r?.summary[r.summary.length - 1] ?? null;
  const finalIteration = last?.iteration ?? 0;
  const num = (value: number | null | undefined) => value == null ? "–" : fmt(value);
  const precisionLabel = selected?.ground_truth ? "Precision@K" : "Judged precision";
  // mAP@K is the mean of the final AP@K value for each saved query/evaluation.
  // This is a query-level aggregate, distinct from the selected query's AP@K.
  const mapValues = (historyRes.data?.evaluations ?? [])
    .map((item) => {
      const rows = item.result?.summary ?? [];
      const latest = rows[rows.length - 1];
      return latest?.MAP;
    })
    .filter((value): value is number => value != null && Number.isFinite(value));
  const meanAveragePrecision = mapValues.length
    ? mapValues.reduce((sum, value) => sum + value, 0) / mapValues.length
    : null;
  const cats = r
    ? Array.from(new Set(r.by_category.map((c) => c.category_name))).map((name) => ({
        name,
        "Before (it. 0)": r.by_category.find((c) => c.category_name === name && c.iteration === 0)?.precision,
        [`After (it. ${finalIteration})`]: r.by_category.find((c) => c.category_name === name && c.iteration === finalIteration)?.precision,
      }))
    : [];

  const chooseEvaluation = (id: number) => {
    setSelectedId(id);
    setSearchParams({ evaluationId: String(id) });
    setMenuOpen(false);
    setDeleteError(null);
  };

  const deleteEvaluation = async () => {
    if (!selected || deleting) return;
    if (!window.confirm(`Delete the evaluation for ${selected.title}? This cannot be undone.`)) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await api.delete(`/evaluation/history/${selected.id}`);
      const remaining = (historyRes.data?.evaluations ?? []).filter((item) => item.id !== selected.id);
      setSelectedId(remaining[0]?.id ?? null);
      setSearchParams(remaining[0] ? { evaluationId: String(remaining[0].id) } : {});
      await historyRes.reload();
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : "Could not delete this evaluation.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="page-header">
        <div>
          <h1 className="h1">Evaluation</h1>
          <p className="mt-1 text-sm text-text-secondary dark:text-slate-400">
            Browse saved AI Search evaluations and compare their real retrieval metrics.
          </p>
        </div>
      </div>

      <div className="card-p space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1">
            <label className="label flex items-center gap-2"><History size={14} /> Saved evaluations</label>
            <div className="relative">
              <button
                type="button"
                className="input flex w-full items-center justify-between gap-3 text-left"
                onClick={() => setMenuOpen((open) => !open)}
                disabled={historyRes.loading || !(historyRes.data?.evaluations.length)}
                aria-expanded={menuOpen}
              >
                <span className="truncate">{selected ? `${selected.title} · ${new Date(selected.created_at).toLocaleString()}` : "No saved evaluations yet"}</span>
                <ChevronDown size={16} className={`shrink-0 transition-transform ${menuOpen ? "rotate-180" : ""}`} />
              </button>
              {menuOpen && (
                <div className="absolute z-30 mt-2 max-h-72 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-700 dark:bg-[#151d2e]">
                  {historyRes.data?.evaluations.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => chooseEvaluation(item.id)}
                      className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${item.id === selectedId ? "bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300" : "text-text-primary hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"}`}
                    >
                      <span className="min-w-0 truncate">{item.title} <span className="text-xs text-text-muted">· {new Date(item.created_at).toLocaleString()}</span></span>
                      {item.id === selectedId && <span className="shrink-0 text-xs font-semibold">Selected</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="text-xs text-text-muted dark:text-slate-500">
            {historyRes.data?.evaluations.length ?? 0} saved evaluation(s)
          </div>
        </div>
        {selected && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
            <div className="min-w-0">
              <h2 className="h2">{selected.title}</h2>
              <p className="text-xs text-text-muted dark:text-slate-500">
                Search #{selected.session_id} · {selected.query_filename} · Top-{selected.top_k} · {selected.iterations.length} iteration(s)
              </p>
              {selected.ground_truth && (
                <p className="mt-1 text-sm text-text-secondary dark:text-slate-400">
                  Ground truth: <strong>{selected.ground_truth.category}</strong>
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={deleteEvaluation}
              disabled={deleting}
              className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-600 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/30"
              title="Delete this saved evaluation"
            >
              <Trash2 size={15} /> {deleting ? "Deleting…" : "Delete evaluation"}
            </button>
          </div>
        )}
        {selected?.evaluation_note && <Notice tone="warn">{selected.evaluation_note}</Notice>}
        {deleteError && <ErrorBox message={deleteError} />}
      </div>

      <ErrorBox message={historyRes.error} />
      {historyRes.loading && <Spinner />}


      {!historyRes.loading && !selected && (
        <Notice>
          No saved evaluations are available yet. Start an AI Search; its evaluation is saved automatically and will appear here.
        </Notice>
      )}

      {r && first && last && (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4 xl:grid-cols-4">
            <Stat label="Iterations" value={r.summary.length} color="blue" />
            <Stat label={`${precisionLabel} (initial)`} value={num(first.precision_mean)} color="orange" />
            <Stat label={`${precisionLabel} (final)`} value={num(last.precision_mean)} color="green" />
            <Stat label="Recall@K initial → final" value={`${num(first.recall_mean)} → ${num(last.recall_mean)}`} color="blue" />
            <Stat label="F1 initial → final" value={`${num(first.f1_mean)} → ${num(last.f1_mean)}`} color="green" />
            <Stat label="AP@K initial → final" value={`${num(first.MAP)} → ${num(last.MAP)}`} color="purple" />
            <Stat label="mAP@K (all evaluations)" value={num(meanAveragePrecision)} color="purple" />
            <Stat label="Initial search time (ms)" value={fmt(first.search_time_ms_mean, 1)} color="blue" />
          </div>

          {/* Keep the four original evaluation plots; values now come from this real search session. */}
          <div className="grid gap-5 md:grid-cols-2">
            <div className="card-p space-y-3">
              <h2 className="h2 flex items-center gap-2">
                <TrendingUp size={16} className="text-brand-500" />
                Precision &amp; Recall by iteration
              </h2>
              <div className="h-56">
                <ResponsiveContainer>
                  <LineChart data={r.summary}>
                    <CartesianGrid strokeDasharray="3 3" stroke={chart.grid} />
                    <XAxis dataKey="iteration" tick={{ fill: chart.tick, fontSize: 11 }} />
                    <YAxis domain={[0, 1]} tick={{ fill: chart.tick, fontSize: 11 }} />
                    <Tooltip formatter={(v: number) => fmt(v, 4)} {...chart.tooltip} />
                    <Legend {...chart.legend} />
                    <Line dataKey="precision_mean" name={precisionLabel} stroke={COLORS[0]} strokeWidth={2.5} dot={false} connectNulls={false} />
                    <Line dataKey="recall_mean" name="Recall@K" stroke={COLORS[1]} strokeWidth={2.5} dot={false} connectNulls={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card-p space-y-3">
              <h2 className="h2">Average Precision@K by iteration</h2>
              <div className="h-56">
                <ResponsiveContainer>
                  <LineChart data={r.summary}>
                    <CartesianGrid strokeDasharray="3 3" stroke={chart.grid} />
                    <XAxis dataKey="iteration" tick={{ fill: chart.tick, fontSize: 11 }} />
                    <YAxis domain={[0, "auto"]} tick={{ fill: chart.tick, fontSize: 11 }} />
                    <Tooltip formatter={(v: number) => fmt(v, 4)} {...chart.tooltip} />
                    <Line dataKey="MAP" name="Average Precision@K" stroke={COLORS[2]} strokeWidth={2.5} dot={false} connectNulls={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card-p space-y-3">
              <h2 className="h2">Search execution time per iteration</h2>
              <div className="h-56">
                <ResponsiveContainer>
                  <BarChart data={r.summary}>
                    <CartesianGrid strokeDasharray="3 3" stroke={chart.grid} />
                    <XAxis dataKey="iteration" tick={{ fill: chart.tick, fontSize: 11 }} />
                    <YAxis tick={{ fill: chart.tick, fontSize: 11 }} />
                    <Tooltip formatter={(v: number) => fmt(v, 2)} {...chart.tooltip} />
                    <Bar dataKey="search_time_ms_mean" name="Search time (ms)" fill={COLORS[0]} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card-p space-y-3">
              <h2 className="h2">Precision for this query: before vs after</h2>
              <div className="h-56">
                {cats.length ? (
                <ResponsiveContainer>
                  <BarChart data={cats}>
                    <CartesianGrid strokeDasharray="3 3" stroke={chart.grid} />
                    <XAxis dataKey="name" fontSize={9} tick={{ fill: chart.tick }} />
                    <YAxis domain={[0, 1]} tick={{ fill: chart.tick, fontSize: 11 }} />
                    <Tooltip formatter={(v: number) => fmt(v, 3)} {...chart.tooltip} />
                    <Legend {...chart.legend} />
                    <Bar dataKey="Before (it. 0)" fill={isDark ? "#4a5568" : "#94a3b8"} radius={[4, 4, 0, 0]} />
                    <Bar dataKey={`After (it. ${finalIteration})`} fill="#4285F4" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center px-4 text-center text-sm text-text-muted dark:text-slate-500">
                    Category comparison requires a query image with a known dataset category.
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="card-p space-y-3">
            <h2 className="h2">Search iteration summary</h2>
            <div className="overflow-x-auto rounded-xl border border-slate-100 dark:border-slate-800/60">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-[#1a2235] text-left text-xs font-medium text-text-secondary dark:text-slate-400">
                  <tr>
                    {["Iteration", "Method", precisionLabel, "Recall@K", "F1", "AP@K", "Search (ms)"].map((h) => (
                      <th key={h} className="px-4 py-3">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50 dark:divide-slate-800/60">
                  {r.summary.map((row) => (
                    <tr key={row.iteration} className="hover:bg-slate-50 dark:hover:bg-[#1a2235] transition-colors">
                      <td className="px-4 py-3 font-medium dark:text-slate-300">{row.iteration}</td>
                      <td className="px-4 py-3">
                        {row.iteration === 0
                          ? <span className="badge-gray">Baseline (w=1)</span>
                          : <span className="badge-blue">Re-weighting Type-1</span>}
                      </td>
                      <td className="px-4 py-3 dark:text-slate-300">{num(row.precision_mean)}</td>
                      <td className="px-4 py-3 dark:text-slate-300">{num(row.recall_mean)}</td>
                      <td className="px-4 py-3 dark:text-slate-300">{num(row.f1_mean)}</td>
                      <td className="px-4 py-3 dark:text-slate-300">{num(row.MAP)}</td>
                      <td className="px-4 py-3 text-text-muted dark:text-slate-500">{fmt(row.search_time_ms_mean, 1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-text-muted dark:text-slate-500">
              Source: {r.params.feedback_type}. Metrics are calculated from this AI Search session only.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
