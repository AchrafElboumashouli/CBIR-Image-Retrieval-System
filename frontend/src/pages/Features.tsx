import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { Layers, Image as ImageIcon } from "lucide-react";
import ImagePicker from "../components/ImagePicker";
import ImageThumb from "../components/ImageThumb";
import { ErrorBox, Modal, Notice, Spinner } from "../components/ui";
import { useAsync } from "../hooks/useAsync";
import { api } from "../services/api";
import { DescriptorView, ImageItem } from "../types";
import { FAMILY_LABELS, fmt } from "../utils/format";
import { getChartTheme } from "../utils/chartTheme";
import { useTheme } from "../contexts/ThemeContext";

const Chart = ({
  data, keys, colors, isDark, xKey = "bin",
}: {
  data: object[];
  keys: string[];
  colors: string[];
  isDark: boolean;
  xKey?: string;
}) => {
  const chart = getChartTheme(isDark);
  return (
    <div className="h-48">
      <ResponsiveContainer>
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke={chart.grid} />
          <XAxis dataKey={xKey} fontSize={10} tick={{ fill: chart.tick }} />

          <YAxis fontSize={10} tick={{ fill: chart.tick }} />
          <Tooltip {...chart.tooltip} />
          {keys.length > 1 && <Legend {...chart.legend} />}
          {keys.map((k, i) => <Bar key={k} dataKey={k} fill={colors[i]} radius={[3, 3, 0, 0]} />)}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

export default function Features() {
  const [sp, setSp] = useSearchParams();
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const id = Number(sp.get("image")) || null;
  const [picker, setPicker] = useState(!id);

  const img = useAsync(
    () => (id ? api.get<ImageItem>(`/images/${id}`).then((r) => r.data) : Promise.resolve(null)),
    [id]
  );
  const d = useAsync(
    () => (id ? api.get<DescriptorView>(`/images/${id}/descriptors`).then((r) => r.data) : Promise.resolve(null)),
    [id]
  );
  const v = d.data;
  const glcmProps = v ? Array.from(new Set(v.glcm.map((g) => g.property))) : [];

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="page-header">

        <div>
          <h1 className="h1">Visual descriptors</h1>
          <p className="mt-1 text-sm text-text-secondary dark:text-slate-400">
            Feature vector analysis — color, texture and shape descriptors
          </p>
        </div>
        <button className="btn-secondary btn-sm" onClick={() => setPicker(true)}>
          <ImageIcon size={14} /> Choose image
        </button>
      </div>

      {picker && (
        <Modal wide onClose={() => setPicker(false)} title="Select an image">
          <ImagePicker
            selectedId={id}
            onSelect={(i) => { setSp({ image: String(i.id) }); setPicker(false); }}
          />
        </Modal>
      )}

      <ErrorBox message={d.error} />
      {d.loading && <Spinner />}

      {!id && !d.loading && (
        <div className="flex flex-col items-center justify-center py-20 animate-fade-up">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-50 dark:bg-brand-500/10 text-brand-500">
            <Layers size={28} />
          </div>
          <h3 className="h3 mb-1">Select an image</h3>
          <p className="mb-5 text-sm text-text-secondary dark:text-slate-400">
            Choose an image to view its feature descriptors.
          </p>

          <button className="btn-primary" onClick={() => setPicker(true)}>
            <ImageIcon size={15} /> Choose image
          </button>
        </div>
      )}

      {v && img.data && (
        <div className="space-y-5">
          {/* Image info card */}
          <div className="card-p flex flex-wrap gap-5">
            <ImageThumb image={img.data} full className="h-40 w-40 rounded-xl shrink-0 object-cover" />
            <div className="text-sm space-y-3 flex-1 min-w-0">
              <div>
                <h2 className="h2 break-all">{img.data.filename}</h2>
                <div className="mt-1 text-text-secondary dark:text-slate-400">
                  Feature vector dimension: <strong className="text-text-primary dark:text-slate-200">{v.dimension}</strong>
                </div>
                {!v.normalized && <Notice tone="warn">No index found — raw feature vector only.</Notice>}
              </div>
              <div className="rounded-xl border border-slate-100 dark:border-slate-800/60 overflow-hidden">
                <table className="text-xs w-full">
                  <thead className="bg-slate-50 dark:bg-[#1a2235]">
                    <tr>
                      <th className="px-3 py-2 text-left text-text-secondary dark:text-slate-400">Family</th>
                      <th className="px-3 py-2 text-left text-text-secondary dark:text-slate-400">Dim</th>
                      <th className="px-3 py-2 text-left text-text-secondary dark:text-slate-400">Range</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50 dark:divide-slate-800/60">
                    {v.blocks.map((b) => (
                      <tr key={b.name}>
                        <td className="px-3 py-1.5 font-medium dark:text-slate-300">{FAMILY_LABELS[b.name] ?? b.name}</td>

                        <td className="px-3 py-1.5 text-text-secondary dark:text-slate-400">{b.dim}</td>
                        <td className="px-3 py-1.5 text-text-muted dark:text-slate-500">[{b.start}, {b.end})</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Charts — 2-column grid */}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="card-p space-y-3">
              <h2 className="h3">RGB histogram ({v.rgb_histogram.bins} bins/channel)</h2>
              <Chart
                data={v.rgb_histogram.R.map((r, i) => ({
                  bin: i, R: r, G: v.rgb_histogram.G[i], B: v.rgb_histogram.B[i],
                }))}
                keys={["R", "G", "B"]}
                colors={["#EA4335", "#34A853", "#4285F4"]}
                isDark={isDark}
              />
            </div>

            <div className="card-p space-y-3">
              <h2 className="h3">HSV histogram (marginals of joint {v.hsv_histogram.bins.join("×")})</h2>
              <Chart
                data={Array.from(
                  { length: Math.max(
                    v.hsv_histogram.marginals.H.length,
                    v.hsv_histogram.marginals.S.length,
                    v.hsv_histogram.marginals.V.length
                  ) },
                  (_, bin) => ({
                    bin,
                    H: v.hsv_histogram.marginals.H[bin],
                    S: v.hsv_histogram.marginals.S[bin],
                    V: v.hsv_histogram.marginals.V[bin],
                  })
                )}
                keys={["H", "S", "V"]}
                colors={["#9333ea", "#0891b2", "#d97706"]}
                isDark={isDark}
              />
            </div>

            <div className="card-p space-y-3">
              <h2 className="h3">Color moments</h2>
              <div className="overflow-x-auto rounded-xl border border-slate-100 dark:border-slate-800/60">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-[#1a2235] text-text-secondary dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2 text-left">Channel</th>
                      <th className="px-3 py-2 text-left">Mean</th>
                      <th className="px-3 py-2 text-left">Std</th>
                      <th className="px-3 py-2 text-left">Skewness</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50 dark:divide-slate-800/60">
                    {v.color_moments.map((m, i) => (
                      <tr key={i} className="hover:bg-slate-50 dark:hover:bg-[#1a2235]">
                        <td className="px-3 py-2 font-medium dark:text-slate-300">{m.space}-{m.channel}</td>
                        <td className="px-3 py-2 dark:text-slate-300">{fmt(m.mean, 4)}</td>
                        <td className="px-3 py-2 dark:text-slate-300">{fmt(m.std, 4)}</td>
                        <td className="px-3 py-2 dark:text-slate-300">{fmt(m.skewness, 4)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>


            <div className="card-p space-y-3">
              <h2 className="h3">Dominant colors</h2>
              <div className="flex flex-wrap gap-2">
                {v.dominant_colors.map((dc, i) => (
                  <div
                    key={i}
                    className="flex items-center gap-2 rounded-xl border border-slate-100 dark:border-slate-800/60 px-3 py-2 hover:shadow-card-hover transition-shadow"
                  >
                    <div
                      className="h-6 w-6 rounded-lg border border-black/10 dark:border-white/10 shadow-sm"
                      style={{ backgroundColor: dc.hex }}
                    />
                    <div className="text-xs">
                      <div className="font-medium text-text-primary dark:text-slate-200">{dc.hex}</div>
                      <div className="text-text-muted dark:text-slate-500">{(dc.proportion * 100).toFixed(1)}%</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {glcmProps.length > 0 && (
              <div className="card-p min-w-0 space-y-3">
                <h2 className="h3">GLCM texture features</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {glcmProps.map((prop) => (
                    <div key={prop} className="min-w-0">
                      <p className="label mb-2">{prop}</p>
                      <Chart
                        data={v.glcm
                          .filter((g) => g.property === prop)
                          .slice()
                          .sort((a, b) => a.distance - b.distance || a.angle - b.angle)
                          .map((g) => ({ combo: `d=${g.distance}, θ=${g.angle}°`, value: g.value }))}
                        xKey="combo"
                        keys={["value"]}
                        colors={["#4285F4"]}
                        isDark={isDark}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {v.lbp_histogram.length > 0 && (
              <div className="card-p min-w-0 self-start h-fit space-y-3">
                <h2 className="h3">LBP histogram ({v.lbp_histogram.length} bins)</h2>
                <Chart
                  data={v.lbp_histogram.map((val, i) => ({ bin: i, LBP: val }))}
                  keys={["LBP"]}
                  colors={["#34A853"]}
                  isDark={isDark}
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
