import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Check, X, BarChart2, RefreshCw, Loader2, ChevronDown, ChevronUp, Info, FlaskConical } from "lucide-react";
import ImageThumb from "../components/ImageThumb";
import { ErrorBox, Notice, Spinner } from "../components/ui";
import { useAsync } from "../hooks/useAsync";
import { api, errorMessage } from "../services/api";
import { Relevance, SearchSession, WeightsView } from "../types";
import { FAMILY_LABELS, fmt } from "../utils/format";
import { getChartTheme } from "../utils/chartTheme";
import { useTheme } from "../contexts/ThemeContext";

function SimilarityBadge({ distance }: { distance: number }) {
  if (distance < 0.3) return <span className="badge-green">High similarity</span>;
  if (distance < 0.6) return <span className="badge-blue">Similar</span>;
  return <span className="badge-gray">Less similar</span>;
}

export default function Feedback() {
  const { sessionId } = useParams();
  const sid = Number(sessionId);
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const chart = getChartTheme(isDark);

  const [viewIt, setViewIt] = useState<number | null>(null);
  const [showInfo, setShowInfo] = useState(false);
  const s = useAsync(
    () =>
      api.get<SearchSession>(`/search/${sid}/results`, {

        params: viewIt === null ? {} : { iteration: viewIt },
      }).then((r) => r.data),
    [sid, viewIt]
  );
  const w = useAsync(
    () => api.get<WeightsView>(`/search/${sid}/weights`).then((r) => r.data),
    [sid, s.data?.current_iteration]
  );
  const [marks, setMarks] = useState<Record<number, Relevance>>({});
  const [err, setErr] = useState<string | null>(null);
  const [warn, setWarn] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const data = s.data;
  const current = data?.current_iteration ?? 0;
  const shownIt = viewIt ?? current;
  const editable = shownIt === current;

  useEffect(() => {
    if (data) setMarks(Object.fromEntries(data.results.map((r) => [r.image.id, r.relevance])));
  }, [data]);

  const nRel = Object.values(marks).filter((m) => m === "relevant").length;
  const nNon = Object.values(marks).filter((m) => m === "non_relevant").length;

  const apply = async () => {
    setBusy(true); setErr(null); setWarn(null);
    try {
      const fb = Object.entries(marks).map(([image_id, relevance]) => ({
        image_id: Number(image_id),
        relevance,
      }));

      const r = await api.post<SearchSession>("/search/feedback", {
        session_id: sid,
        iteration: current,
        feedback: fb,
      });
      if (r.data.warning) setWarn(r.data.warning);
      if (r.data.updated) {
        setViewIt(null);
        s.setData({ ...r.data, query_image: data?.query_image });
        w.reload();
      } else s.reload();
    } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };

  if (s.loading && !data) return <Spinner />;
  if (!data) return <ErrorBox message={s.error} />;

  const fam = w.data?.iterations
    .find((i) => i.iteration === current)
    ?.families.map((f) => ({
      name: FAMILY_LABELS[f.name] ?? f.name,
      importance: f.relative_importance,
    }));

  const toggle = (id: number, v: Relevance) =>
    setMarks({ ...marks, [id]: marks[id] === v ? "unmarked" : v });

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Header */}
      <div className="page-header">
        <div>

          <h1 className="h1">Improve your search results</h1>
          <p className="mt-1 text-sm text-text-secondary dark:text-slate-400">
            Help the system understand what images you're looking for.
          </p>
        </div>
        <div className="flex gap-2">
          <Link className="btn-secondary btn-sm" to={`/search/${sid}/weights`}>
            <BarChart2 size={14} /> View weights
          </Link>
          <Link className="btn-secondary btn-sm" to="/search">
            <RefreshCw size={14} /> New search
          </Link>
          <Link className="btn-secondary btn-sm" to={`/evaluation?sessionId=${sid}`}>
            <FlaskConical size={14} /> Evaluation
          </Link>
        </div>
      </div>

      {/* Session info */}
      <div className="card-p">
        <div className="flex flex-wrap items-center gap-5">
          {data.query_image && (
            <div className="flex items-center gap-3">
              <ImageThumb image={data.query_image} className="h-16 w-16 rounded-xl" />
              <div>
                <p className="text-xs text-text-muted dark:text-slate-500">Query image</p>
                <p className="font-medium text-text-primary dark:text-slate-200">{data.query_image.filename}</p>
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-4 text-sm">
            {[
              { label: "Iteration", val: current, cls: "" },
              { label: "Top-K", val: data.top_k, cls: "" },
              { label: "Relevant", val: nRel, cls: "text-success dark:text-emerald-400" },

              { label: "Non-relevant", val: nNon, cls: "text-danger dark:text-red-400" },
              {
                label: "Search time",
                val: `${fmt(data.iterations.find((i) => i.iteration === shownIt)?.time_ms, 1)} ms`,
                cls: "",
              },
            ].map(({ label, val, cls }) => (
              <div key={label}>
                <p className="text-xs text-text-muted dark:text-slate-500">{label}</p>
                <p className={`font-semibold text-text-primary dark:text-slate-200 ${cls}`}>{val}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Iteration history */}
      {data.iterations.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-text-muted dark:text-slate-500">Iteration history:</span>
          {data.iterations.map((i) => (
            <button
              key={i.iteration}
              className={`btn-sm ${shownIt === i.iteration ? "btn-primary" : "btn-secondary"}`}
              onClick={() => setViewIt(i.iteration === current ? null : i.iteration)}
            >
              {i.iteration === 0 ? "Initial (w=1)" : `Iteration ${i.iteration}`}
            </button>
          ))}
        </div>
      )}


      {warn && <Notice tone="warn">{warn}</Notice>}
      <ErrorBox message={err ?? s.error} />
      {!editable && (
        <Notice>
          Viewing iteration {shownIt} (read-only). Return to iteration {current} to give feedback.
        </Notice>
      )}

      {/* Results grid */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 stagger">
        {data.results.map((r) => {
          const isRel = marks[r.image.id] === "relevant";
          const isNon = marks[r.image.id] === "non_relevant";
          return (
            <div
              key={r.image.id}
              className="overflow-hidden rounded-xl border-2 bg-white dark:bg-[#161d2e] shadow-card transition-all duration-200"
              style={{
                borderColor: isRel
                  ? "#34A853"
                  : isNon
                  ? "#EA4335"
                  : "transparent",
                boxShadow: isRel
                  ? "0 0 0 2px #34A853, 0 4px 16px rgba(52,168,83,0.15)"
                  : isNon
                  ? "0 0 0 2px #EA4335, 0 4px 16px rgba(234,67,53,0.15)"
                  : undefined,
              }}
            >
              <div className="relative">
                <ImageThumb image={r.image} className="aspect-square w-full" />

                <div className="absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-lg bg-black/60 text-xs font-bold text-white">
                  #{r.rank}
                </div>
                {isRel && (
                  <div className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-lg bg-success animate-scale-in">
                    <Check size={13} className="text-white" />
                  </div>
                )}
                {isNon && (
                  <div className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-lg bg-danger animate-scale-in">
                    <X size={13} className="text-white" />
                  </div>
                )}
              </div>
              <div className="p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <SimilarityBadge distance={r.distance} />
                  <span className="text-xs text-text-muted dark:text-slate-500">d={fmt(r.distance, 3)}</span>
                </div>
                {r.category && (
                  <p className="truncate text-xs text-text-muted dark:text-slate-500">{r.category}</p>
                )}
                {editable && (
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => toggle(r.image.id, "relevant")}
                      className={`flex flex-1 items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-medium transition-all ${
                        isRel
                          ? "bg-success text-white"
                          : "bg-slate-100 dark:bg-slate-800 text-text-secondary dark:text-slate-400 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 hover:text-success"
                      }`}
                    >

                      <Check size={12} /> Relevant
                    </button>
                    <button
                      onClick={() => toggle(r.image.id, "non_relevant")}
                      className={`flex flex-1 items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-medium transition-all ${
                        isNon
                          ? "bg-danger text-white"
                          : "bg-slate-100 dark:bg-slate-800 text-text-secondary dark:text-slate-400 hover:bg-red-50 dark:hover:bg-red-900/20 hover:text-danger"
                      }`}
                    >
                      <X size={12} /> No
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Sticky apply bar */}
      {editable && (
        <div className="sticky bottom-4 z-30">
          <div
            className="mx-auto max-w-2xl rounded-2xl border p-4 shadow-modal backdrop-blur-md"
            style={{
              background: isDark ? "rgba(22,29,46,0.95)" : "rgba(255,255,255,0.95)",
              borderColor: isDark ? "#1f2d45" : "#e8f0fe",
            }}
          >
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 text-sm">

                <span className="font-medium text-text-primary dark:text-slate-200">Feedback:</span>
                <span className="badge-green">{nRel} relevant</span>
                <span className="badge-orange">{nNon} non-relevant</span>
              </div>
              <div className="ml-auto flex gap-2">
                <button
                  className="btn-secondary btn-sm"
                  onClick={() =>
                    setMarks(
                      Object.fromEntries(data.results.map((r) => [r.image.id, "unmarked" as Relevance]))
                    )
                  }
                >
                  Clear all
                </button>
                <button className="btn-primary" disabled={busy || nRel === 0} onClick={apply}>
                  {busy
                    ? <><Loader2 size={15} className="animate-spin" /> Applying…</>
                    : <><RefreshCw size={15} /> Apply &amp; re-rank</>}
                </button>
              </div>
            </div>
            {nRel === 0 && (
              <p className="mt-2 text-xs text-text-muted dark:text-slate-500">
                Mark at least one image as relevant to run Type-1 re-weighting.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Feature weights */}

      {fam && fam.length > 0 && (
        <div className="card-p space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-100 dark:bg-brand-500/20">
                <BarChart2 size={18} className="text-brand-600 dark:text-brand-400" />
              </div>
              <div>
                <h2 className="h2">Feature family importance</h2>
                <p className="text-xs text-text-muted dark:text-slate-500">
                  Iteration {current} · relative importance (1 = neutral)
                </p>
              </div>
            </div>
            <button onClick={() => setShowInfo(!showInfo)} className="btn-ghost btn-icon">
              {showInfo ? <ChevronUp size={16} /> : <Info size={16} />}
            </button>
          </div>

          {showInfo && (
            <Notice>
              <strong>Type-1 Re-weighting:</strong> adjusts feature importance based on the standard deviation
              of retrieved images vs. relevant images. Formula: w<sub>i</sub><sup>k+1</sup> = (ε + σ<sub>Nr,i</sub>) /
              (ε + σ<sub>rel,i</sub>), ε = 0.0001
            </Notice>
          )}

          <div className="space-y-3">
            {fam.map((f) => (
              <div key={f.name} className="flex items-center gap-3">
                <span className="w-36 shrink-0 text-sm text-text-secondary dark:text-slate-400">{f.name}</span>
                <div className="flex-1 overflow-hidden rounded-full h-2.5" style={{ background: isDark ? "#1f2d45" : "#f1f5f9" }}>

                  <div
                    className="h-full rounded-full transition-all duration-700 progress-animated"
                    style={{
                      width: `${Math.min(f.importance / 2, 1) * 100}%`,
                      background: f.importance > 1
                        ? "linear-gradient(90deg,#34A853,#4ade80)"
                        : f.importance < 0.8
                        ? "linear-gradient(90deg,#FBBC04,#fbbf24)"
                        : "linear-gradient(135deg,#4285F4,#7BAAF7)",
                    }}
                  />
                </div>
                <span className="w-12 text-right text-xs font-medium text-text-secondary dark:text-slate-400">
                  {f.importance.toFixed(2)}×
                </span>
              </div>
            ))}
          </div>

          <div className="h-48">
            <ResponsiveContainer>
              <BarChart data={fam} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={chart.grid} />
                <XAxis dataKey="name" fontSize={10} tick={{ fill: chart.tick }} />
                <YAxis fontSize={10} tick={{ fill: chart.tick }} />
                <Tooltip {...chart.tooltip} />
                <Bar dataKey="importance" radius={[6, 6, 0, 0]}>
                  {fam.map((f, i) => (
                    <Cell
                      key={i}
                      fill={f.importance > 1 ? "#34A853" : f.importance < 0.8 ? "#FBBC04" : "#4285F4"}
                    />

                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}
