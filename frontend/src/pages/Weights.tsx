import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Bar, BarChart, CartesianGrid, Legend, Line, LineChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { ArrowLeft, Layers, TrendingUp } from "lucide-react";
import { ErrorBox, Notice, Spinner } from "../components/ui";
import { useAsync } from "../hooks/useAsync";
import { api } from "../services/api";
import { WeightsView } from "../types";
import { COLORS, FAMILY_LABELS, fmt } from "../utils/format";
import { getChartTheme } from "../utils/chartTheme";
import { useTheme } from "../contexts/ThemeContext";

export default function Weights() {
  const sid = Number(useParams().sessionId);
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const chart = getChartTheme(isDark);

  const { data, loading, error } = useAsync(
    () => api.get<WeightsView>(`/search/${sid}/weights`).then((r) => r.data),
    [sid]
  );
  const [it, setIt] = useState<number | null>(null);
  const [block, setBlock] = useState("hsv_histogram");
  const [logScale, setLogScale] = useState(false);

  const evo = useMemo(
    () =>

      data?.iterations.map((i) => ({
        iteration: i.iteration,
        ...Object.fromEntries(
          i.families.map((f) => [FAMILY_LABELS[f.name] ?? f.name, f.relative_importance])
        ),
      })) ?? [],
    [data]
  );

  if (loading) return <Spinner />;
  if (!data) return <ErrorBox message={error} />;

  const cur = data.iterations[it ?? data.iterations.length - 1];
  const b = data.blocks.find((x) => x.name === block)!;
  const comps = Array.from({ length: b.dim }, (_, j) => {
    const i = b.start + j;
    return {
      name: data.feature_names[i],
      idx: i,
      weight: cur.weights[i],
      sigma_retrieved: cur.sigma_retrieved[i] ?? 0,
      sigma_relevant: cur.sigma_relevant[i] ?? 0,
    };
  });

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="page-header">
        <div>
          <h1 className="h1">Feature Weights — Type-1 Re-weighting</h1>
          <p className="mt-1 text-sm text-text-secondary dark:text-slate-400">
            w = (ε + σ<sub>Nr</sub>) / (ε + σ<sub>rel</sub>), ε = {data.epsilon}

          </p>
        </div>
        <Link className="btn-secondary btn-sm" to={`/search/${sid}`}>
          <ArrowLeft size={14} /> Back to results
        </Link>
      </div>

      {/* Family evolution chart */}
      <div className="card-p space-y-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-100 dark:bg-brand-500/20">
            <TrendingUp size={18} className="text-brand-600 dark:text-brand-400" />
          </div>
          <div>
            <h2 className="h2">Relative importance evolution by family</h2>
            <p className="text-xs text-text-muted dark:text-slate-500">{data.note}</p>
          </div>
        </div>
        <div className="h-64">
          <ResponsiveContainer>
            <LineChart data={evo}>
              <CartesianGrid strokeDasharray="3 3" stroke={chart.grid} />
              <XAxis dataKey="iteration" tick={{ fill: chart.tick, fontSize: 11 }} />
              <YAxis tick={{ fill: chart.tick, fontSize: 11 }} />
              <Tooltip {...chart.tooltip} />
              <Legend {...chart.legend} />
              {data.blocks.map((x, i) => (
                <Line
                  key={x.name}
                  dataKey={FAMILY_LABELS[x.name] ?? x.name}
                  stroke={COLORS[i % COLORS.length]}
                  strokeWidth={2.5}

                  dot={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Component-level analysis */}
      <div className="card-p space-y-5">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-100 dark:bg-brand-500/20">
            <Layers size={18} className="text-brand-600 dark:text-brand-400" />
          </div>
          <h2 className="h2">Component-level analysis</h2>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="label">Iteration</label>
            <select className="input w-40" value={cur.iteration} onChange={(e) => setIt(Number(e.target.value))}>
              {data.iterations.map((i) => (
                <option key={i.iteration} value={i.iteration}>
                  {i.iteration === 0 ? "0 (initial weights = 1)" : `Iteration ${i.iteration}`}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Feature family</label>
            <select className="input w-52" value={block} onChange={(e) => setBlock(e.target.value)}>
              {data.blocks.map((x) => (

                <option key={x.name} value={x.name}>
                  {FAMILY_LABELS[x.name] ?? x.name} ({x.dim} dims)
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 text-sm text-text-secondary dark:text-slate-400 cursor-pointer">
            <input type="checkbox" className="rounded" checked={logScale} onChange={(e) => setLogScale(e.target.checked)} />
            Log scale
          </label>
        </div>

        {cur.iteration === 0 && (
          <Notice>
            Iteration 0: initial weights w<sub>i</sub><sup>0</sup> = 1 (no σ available).
          </Notice>
        )}

        <div className="grid gap-5 lg:grid-cols-2">
          <div>
            <p className="label mb-2">Weights per component</p>
            <div className="h-56">
              <ResponsiveContainer>
                <BarChart data={comps}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chart.grid} />
                  <XAxis dataKey="idx" fontSize={10} tick={{ fill: chart.tick }} />
                  <YAxis
                    scale={logScale ? "log" : "auto"}
                    domain={logScale ? ["auto", "auto"] : [0, "auto"]}
                    allowDataOverflow
                    tick={{ fill: chart.tick, fontSize: 10 }}
                  />

                  <Tooltip
                    formatter={(v: number) => fmt(v, 4)}
                    labelFormatter={(i) => data.feature_names[Number(i)]}
                    {...chart.tooltip}
                  />
                  <Bar dataKey="weight" fill="#4285F4" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div>
            <p className="label mb-2">σ retrieved vs σ relevant</p>
            <div className="h-56">
              <ResponsiveContainer>
                <BarChart data={comps}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chart.grid} />
                  <XAxis dataKey="idx" fontSize={10} tick={{ fill: chart.tick }} />
                  <YAxis tick={{ fill: chart.tick, fontSize: 10 }} />
                  <Tooltip
                    formatter={(v: number) => fmt(v, 4)}
                    labelFormatter={(i) => data.feature_names[Number(i)]}
                    {...chart.tooltip}
                  />
                  <Legend {...chart.legend} />
                  <Bar dataKey="sigma_retrieved" name="σ retrieved (Nr)" fill="#FBBC04" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="sigma_relevant" name="σ relevant" fill="#34A853" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>


        {/* Table */}
        <div className="max-h-72 overflow-auto rounded-xl border border-slate-100 dark:border-slate-800/60">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-slate-50 dark:bg-[#1a2235] text-left font-medium text-text-secondary dark:text-slate-400">
              <tr>
                {["#", "Component", "Weight", "σ retrieved", "σ relevant"].map((h) => (
                  <th key={h} className="px-3 py-2.5">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50 dark:divide-slate-800/60">
              {comps.map((c) => (
                <tr key={c.idx} className="hover:bg-slate-50 dark:hover:bg-[#1a2235] transition-colors">
                  <td className="px-3 py-2 text-text-muted dark:text-slate-500">{c.idx}</td>
                  <td className="px-3 py-2 font-medium dark:text-slate-300">{c.name}</td>
                  <td className="px-3 py-2 dark:text-slate-300">{fmt(c.weight, 4)}</td>
                  <td className="px-3 py-2 text-orange-600 dark:text-orange-400">{fmt(cur.sigma_retrieved[c.idx], 4)}</td>
                  <td className="px-3 py-2 text-emerald-600 dark:text-emerald-400">{fmt(cur.sigma_relevant[c.idx], 4)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
