import { Link } from "react-router-dom";
import { Images, FolderOpen, ScanSearch, TrendingUp, ChevronRight, Database, Layers, Clock, Upload, Zap } from "lucide-react";
import {
  Bar, BarChart, CartesianGrid, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from "recharts";
import { ErrorBox, Spinner, Stat } from "../components/ui";
import { useAsync } from "../hooks/useAsync";
import { api } from "../services/api";
import { DashboardData } from "../types";
import { getChartTheme } from "../utils/chartTheme";
import { useTheme } from "../contexts/ThemeContext";

export default function Dashboard() {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const chart = getChartTheme(isDark);

  const { data, loading, error } = useAsync(
    () => api.get<DashboardData>("/dashboard").then((r) => r.data),
    []
  );
  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error} />;
  const d = data.dataset;
  const cats = d ? Object.entries(d.images_per_category).map(([name, n]) => ({ name, n })) : [];

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Header */}
      <div className="page-header">

        <div>
          <h1 className="h1">Your memories, beautifully organized.</h1>
          <p className="mt-1 text-sm text-text-secondary dark:text-slate-400">
            Explore, manage and discover your photo collection with AI.
          </p>
        </div>
        <div className="flex gap-2">
          <Link to="/gallery" className="btn-primary">
            <Upload size={15} /> Upload photos
          </Link>
          <Link to="/search" className="btn-secondary">
            <ScanSearch size={15} /> AI Search
          </Link>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4 stagger">
        <Stat label="Total images" value={data.total_images} icon={<Images size={16} />} color="blue" />
        <Stat label="My images" value={data.my_images} icon={<Upload size={16} />} color="green" />
        <Stat label="Categories" value={data.total_categories} icon={<FolderOpen size={16} />} color="orange" />
        <Stat label="AI Searches" value={data.searches} icon={<ScanSearch size={16} />} color="purple" />
      </div>

      {/* Quick actions */}
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          {
            to: "/search",
            icon: <ScanSearch size={22} className="text-brand-500" />,
            title: "AI Image Search",
            desc: "Find visually similar images using CBIR",

            bg: "bg-brand-50 dark:bg-brand-500/10",
            accent: "group-hover:text-brand-600",
          },
          {
            to: "/gallery",
            icon: <Images size={22} className="text-emerald-600 dark:text-emerald-400" />,
            title: "Photo Gallery",
            desc: "Browse and manage your entire collection",
            bg: "bg-emerald-50 dark:bg-emerald-900/20",
            accent: "group-hover:text-emerald-600",
          },
          {
            to: "/evaluation",
            icon: <TrendingUp size={22} className="text-orange-500 dark:text-orange-400" />,
            title: "Evaluation",
            desc: "Measure precision, recall and F1 scores",
            bg: "bg-orange-50 dark:bg-orange-900/20",
            accent: "group-hover:text-orange-600",
          },
        ].map(({ to, icon, title, desc, bg, accent }) => (
          <Link
            key={to}
            to={to}
            className="card-p quick-action-card group flex items-start gap-4 border-transparent hover:border-slate-200/60 dark:hover:border-slate-700/60"
          >
            <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-transform group-hover:scale-110 ${bg}`}>
              {icon}
            </div>
            <div className="min-w-0 flex-1">
              <div className={`font-medium text-text-primary dark:text-slate-200 transition-colors ${accent}`}>
                {title}
              </div>

              <div className="mt-0.5 text-xs text-text-secondary dark:text-slate-500">{desc}</div>
            </div>
            <ChevronRight
              size={16}
              className={`mt-1 shrink-0 text-text-muted transition-all group-hover:translate-x-1 group-hover:text-brand-500`}
            />
          </Link>
        ))}
      </div>

      {!data.index_available && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10 px-5 py-4 text-sm text-amber-800 dark:text-amber-300 flex items-start gap-3">
          <Zap size={16} className="mt-0.5 shrink-0 text-amber-500" />
          <div>
            <strong className="font-semibold">Index not found.</strong> Run{" "}
            <code className="rounded bg-amber-100 dark:bg-amber-900/30 px-1.5 py-0.5 font-mono text-xs">
              python scripts/build_index.py --dataset …
            </code>{" "}
            then{" "}
            <code className="rounded bg-amber-100 dark:bg-amber-900/30 px-1.5 py-0.5 font-mono text-xs">
              flask import-dataset
            </code>{" "}
            to enable CBIR search.
          </div>
        </div>
      )}

      {/* Dataset statistics and recent activity share one responsive row */}
      <div className={d ? "grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]" : ""}>
      {/* Dataset stats */}
      {d && (
        <div className="card-p space-y-5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-100 dark:bg-brand-500/20">

              <Database size={18} className="text-brand-600 dark:text-brand-400" />
            </div>
            <div>
              <h2 className="h2">Dataset statistics</h2>
              <p className="text-xs text-text-secondary dark:text-slate-500">Measured at index build time</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
            {[
              { label: "Indexed images", val: d.n_indexed, icon: <Images size={14} /> },
              { label: "Corrupted", val: d.n_corrupted, icon: null },
              { label: "Duplicates", val: d.n_duplicates, icon: null },
              { label: "Categories", val: d.n_categories, icon: <FolderOpen size={14} /> },
              { label: "Width range", val: `${d.width_min}–${d.width_max}px`, icon: null },
              { label: "Height range", val: `${d.height_min}–${d.height_max}px`, icon: null },
              { label: "Feature dim", val: d.feature_dim, icon: <Layers size={14} /> },
              {
                label: "Formats",
                val: Object.entries(d.formats).map(([k, v]) => `${k}(${v})`).join(" "),
                icon: null,
              },
            ].map(({ label, val, icon }) => (
              <div
                key={label}
                className="rounded-xl px-4 py-3 dark:bg-[#1a2235] bg-slate-50"
              >
                <div className="mb-1 flex items-center gap-1.5 text-xs text-text-muted dark:text-slate-500">
                  {icon}
                  {label}
                </div>
                <div className="font-semibold text-text-primary dark:text-slate-200 truncate">{val}</div>

              </div>
            ))}
          </div>

          <div className="text-xs text-text-muted dark:text-slate-500">
            Label source: {d.label_source}
          </div>

          {cats.length > 0 && (
            <div className="h-56">
              <ResponsiveContainer>
                <BarChart data={cats} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chart.grid} />
                  <XAxis
                    dataKey="name"
                    fontSize={9}
                    interval={0}
                    angle={-35}
                    textAnchor="end"
                    height={72}
                    tickMargin={8}
                    minTickGap={0}
                    tick={{ fill: chart.tick }}
                  />
                  <YAxis fontSize={10} tick={{ fill: chart.tick }} />
                  <Tooltip {...chart.tooltip} />
                  <Bar
                    dataKey="n"
                    fill={isDark ? "#60A5FA" : "#4285F4"}
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      )}

      {/* Recent activity */}
      <div className="card-p min-w-0">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800/60">

            <Clock size={18} className="text-text-secondary dark:text-slate-400" />
          </div>
          <h2 className="h2">Recent activity</h2>
        </div>
        {data.recent_activity.length === 0 ? (
          <p className="py-6 text-center text-sm text-text-secondary dark:text-slate-500">
            No recent activity yet. Upload photos or run a search to get started.
          </p>
        ) : (
          <div className="divide-y divide-slate-50 dark:divide-slate-800/60">
            {data.recent_activity.map((a, i) => (
              <div key={i} className="flex min-w-0 flex-col gap-1 py-3 text-sm">
                <div className="flex min-w-0 flex-wrap items-start gap-2">
                  <span className="badge-blue shrink-0">{a.type}</span>
                  {a.type === "search" ? (
                    <Link
                      className="min-w-0 break-words text-brand-600 dark:text-brand-400 hover:underline"
                      to={`/search/${a.id}`}
                    >
                      {a.label}
                    </Link>
                  ) : (
                    <span className="min-w-0 break-words text-text-primary dark:text-slate-300">{a.label}</span>
                  )}
                </div>
                <span className="text-xs text-text-muted dark:text-slate-500">
                  {new Date(a.at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}

      </div>
      </div>
    </div>
  );
}
