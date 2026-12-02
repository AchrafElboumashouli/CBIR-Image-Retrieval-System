import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Area, AreaChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Wand2, Image as ImageIcon, Play, Eye, Loader2, SlidersHorizontal, RotateCcw, Info, ChevronDown, Sparkles, Undo2, Redo2, Check } from "lucide-react";
import ImagePicker from "../components/ImagePicker";
import ImageThumb from "../components/ImageThumb";
import { ErrorBox, Modal, Notice } from "../components/ui";
import { useAsync } from "../hooks/useAsync";
import { useTheme } from "../contexts/ThemeContext";
import { api, errorMessage } from "../services/api";
import { ImageItem, OperationSpec, ParamSpec, TransformPreview } from "../types";

function previewImageSrc(value: string) {
  return /^data:image\/[a-zA-Z0-9.+-]+;base64,/.test(value)
    ? value
    : `data:image/png;base64,${value}`;
}

function humanize(value: string) {
  return value
    .replace(/[_-]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function operationInsight(operation: OperationSpec) {
  const identity = `${operation.key} ${operation.label} ${operation.group}`.toLowerCase();
  const insights: [RegExp, string, string][] = [
    [/(gaussian|median|bilateral|blur|smooth)/, "Smoothing & noise reduction", "This family of operations generally reduces local image variation. The selected filter and its parameter values determine how strongly nearby pixels influence the result."],
    [/(sharpen|unsharp|detail)/, "Detail enhancement", "This family generally increases local contrast around image details. Strong settings can also amplify noise, so compare the preview with the original."],
    [/(edge|canny|sobel|laplacian|gradient)/, "Edge analysis", "This family generally emphasizes intensity transitions and boundaries. Thresholds or kernel settings, when provided, control which transitions remain visible."],
    [/(threshold|binar|otsu)/, "Thresholding & segmentation", "This family generally separates pixels according to intensity or color criteria. The selected thresholding mode and its parameters determine the resulting regions."],
    [/(morph|erode|dilate|opening|closing)/, "Morphological processing", "This family generally modifies foreground regions using a neighborhood or structuring element. Kernel size and iteration settings can change object boundaries."],
    [/(bright|contrast|gamma|equaliz|clahe)/, "Intensity & contrast adjustment", "This family generally remaps image intensity values to change brightness or local/global contrast. Review the preview for clipping or loss of detail."],
    [/(gray|grey|grayscale|color.?space|hsv|rgb)/, "Color transformation", "This family generally changes the image color representation or channel values. The preview helps verify the visual effect before saving."],
    [/(resize|scale|thumbnail)/, "Image dimensions", "This family generally changes the image dimensions. Check the configured dimensions and aspect-ratio behavior before applying."],
    [/(rotate|flip|transpose|affine|perspective)/, "Geometric transformation", "This family generally changes image orientation or geometry. Inspect the preview for cropping, interpolation, and output dimensions."],
    [/(noise|salt|pepper|speckle)/, "Noise operation", "This family generally adds or modifies image noise. Use the parameter controls to configure the operation and compare the preview before saving."],
    [/(color|hue|saturat|channel)/, "Color adjustment", "This family generally modifies color channels or color appearance. The available controls below are taken directly from the backend operation specification."]
  ];
  const match = insights.find(([pattern]) => pattern.test(identity));
  return match
    ? { title: match[1], description: match[2] }
    : {
        title: `${humanize(operation.group)} operation`,
        description: `The backend exposes this transformation as “${operation.label}”. Its exact processing behavior is defined by the server implementation; the controls below are generated from the parameters returned by the API.`
      };
}

function parameterHint(param: ParamSpec) {
  const name = `${param.name} ${param.label}`.toLowerCase();
  if (/(kernel|ksize|window)/.test(name)) return "Neighborhood or kernel size. Larger values usually affect a wider area.";
  if (/(sigma|std|deviation)/.test(name)) return "Controls the spread or strength of a filter parameter.";
  if (/(threshold|thresh)/.test(name)) return "Defines the cutoff used by the operation.";
  if (/(iteration|repeat)/.test(name)) return "Controls how many times the operation is repeated.";
  if (/(angle|rotation)/.test(name)) return "Angular setting for the transformation.";
  if (/(radius|distance)/.test(name)) return "Controls the spatial extent or distance used by the operation.";
  if (/(alpha|beta|gamma|factor|scale|strength|amount)/.test(name)) return "Adjusts the intensity or scale of the effect.";
  return `Backend default: ${String(param.default)}${param.min !== null || param.max !== null ? ` · Allowed range: ${param.min ?? "—"} to ${param.max ?? "—"}` : ""}.`;
}

function ParameterControl({
  param,
  value,
  onChange
}: {
  param: ParamSpec;
  value: number | boolean | string | undefined;
  onChange: (value: number | boolean | string) => void;
}) {
  const numeric = param.type === "int" || param.type === "float";
  const bounded = numeric && param.min !== null && param.max !== null && param.max > param.min;
  const numberValue = typeof value === "number" && Number.isFinite(value) ? value : Number(param.default);
  const step = param.type === "int" ? 1 : 0.01;
  const pct = bounded
    ? Math.max(0, Math.min(100, ((numberValue - (param.min as number)) / ((param.max as number) - (param.min as number))) * 100))
    : 0;

  return (
    <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 transition-colors dark:border-slate-700/60 dark:bg-slate-800/35">
      <div className="mb-2 flex items-start justify-between gap-3">
        <label className="text-sm font-medium text-slate-800 dark:text-slate-100" htmlFor={`param-${param.name}`}>
          {param.label}
        </label>
        {numeric && (
          <span className="rounded-lg bg-white px-2 py-1 font-mono text-xs font-semibold tabular-nums text-brand-600 shadow-sm dark:bg-slate-900 dark:text-brand-300">
            {numberValue}
          </span>
        )}
      </div>

      {param.type === "bool" ? (
        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg bg-white px-3 py-2.5 text-sm text-slate-700 dark:bg-slate-900/70 dark:text-slate-200">
          <span>{value ? "Enabled" : "Disabled"}</span>
          <input
            id={`param-${param.name}`}
            type="checkbox"
            checked={Boolean(value)}
            onChange={(event) => onChange(event.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
          />
        </label>
      ) : param.type === "choice" ? (
        <div className="relative">
          <select
            id={`param-${param.name}`}
            className="input appearance-none pr-10"
            value={String(value ?? param.default)}
            onChange={(event) => onChange(event.target.value)}
          >
            {(param.options ?? []).map((option) => <option key={option} value={option}>{humanize(option)}</option>)}
          </select>
          <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
        </div>
      ) : (
        <div className="space-y-2.5">
          {bounded && (
            <input
              aria-label={`${param.label} slider`}
              type="range"
              min={param.min as number}
              max={param.max as number}
              step={step}
              value={numberValue}
              onChange={(event) => onChange(param.type === "int" ? Math.round(Number(event.target.value)) : Number(event.target.value))}
              style={{ "--range-pct": `${pct}%` } as CSSProperties}
              className="w-full"
            />
          )}
          <div className="flex items-center gap-2">
            <input
              id={`param-${param.name}`}
              className="input"
              type="number"
              min={param.min ?? undefined}
              max={param.max ?? undefined}
              step={step}
              value={value === undefined ? "" : String(value)}
              onChange={(event) => {
                if (event.target.value === "") return;
                const next = Number(event.target.value);
                if (Number.isFinite(next)) onChange(param.type === "int" ? Math.round(next) : next);
              }}
            />
            {param.min !== null && param.max !== null && (
              <span className="shrink-0 text-[11px] tabular-nums text-text-muted">{param.min}–{param.max}</span>
            )}
          </div>
        </div>
      )}
      <p className="mt-2 text-[11px] leading-relaxed text-text-muted">{parameterHint(param)}</p>
    </div>
  );
}

function OperationDropdown({
  value,
  groups,
  disabled,
  onChange
}: {
  value: string;
  groups: Record<string, OperationSpec[]>;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = Object.values(groups).flat().find((operation) => operation.key === value);
  const selectedLabel = value === "none" ? "None — original image" : selected?.label ?? "Choose an operation";

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const choose = (next: string) => {
    onChange(next);
    setOpen(false);
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        className={`input flex w-full items-center justify-between gap-3 text-left transition-all ${open ? "border-brand-400 ring-2 ring-brand-500/15 dark:border-brand-400" : "hover:border-slate-300 dark:hover:border-slate-600"} disabled:cursor-not-allowed disabled:opacity-60`}
      >
        <span className="min-w-0 truncate font-medium text-text-primary">{selectedLabel}</span>
        <ChevronDown size={16} className={`shrink-0 text-slate-400 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-[calc(100%+8px)] z-50 overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xl shadow-slate-900/10 ring-1 ring-black/5 dark:border-slate-700 dark:bg-slate-900 dark:shadow-black/30 dark:ring-white/5">
          <div className="max-h-80 overflow-y-auto p-1.5 [scrollbar-gutter:stable]">
            <div className="mb-1 border-b border-slate-100 pb-1.5 dark:border-slate-800">
              <button
                type="button"
                role="option"
                aria-selected={value === "none"}
                onClick={() => choose("none")}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${value === "none" ? "bg-brand-50 font-semibold text-brand-700 dark:bg-brand-500/15 dark:text-brand-300" : "text-text-primary hover:bg-slate-50 dark:hover:bg-slate-800"}`}
              >
                <span>None — original image</span>
                {value === "none" && <Check size={15} className="shrink-0" />}
              </button>
            </div>
            {Object.entries(groups).map(([group, items]) => (
              <div key={group} className="py-1">
                <div className="px-3 pb-1 pt-1.5 text-[10px] font-bold uppercase tracking-[0.09em] text-slate-400 dark:text-slate-500">
                  {group}
                </div>
                <div className="space-y-0.5">
                  {items.map((operation) => {
                    const active = value === operation.key;
                    return (
                      <button
                        key={operation.key}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => choose(operation.key)}
                        className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors ${active ? "bg-brand-50 font-semibold text-brand-700 dark:bg-brand-500/15 dark:text-brand-300" : "text-text-primary hover:bg-slate-50 dark:hover:bg-slate-800"}`}
                      >
                        <span className="min-w-0 truncate">{operation.label}</span>
                        {active && <Check size={15} className="shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <div className="border-t border-slate-100 bg-slate-50/80 px-3 py-2 text-[10px] text-slate-400 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-500">
            Choose an operation to update the live preview
          </div>
        </div>
      )}
    </div>
  );
}

type StudioSnapshot = {
  steps: Array<{ operation: string; params: Record<string, number | boolean | string> }>;
  op: string;
  params: Record<string, number | boolean | string>;
};

export default function Studio() {
  const [sp, setSp] = useSearchParams();
  const imageId = Number(sp.get("image")) || null;
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const [picker, setPicker] = useState(!imageId);
  const ops = useAsync(() => api.get<{ operations: OperationSpec[] }>("/transformations").then((r) => r.data.operations), []);
  const image = useAsync(() => imageId ? api.get<ImageItem>(`/images/${imageId}`).then((r) => r.data) : Promise.resolve(null), [imageId]);
  const history = useAsync(() => imageId ? api.get<{ lineage: ImageItem[]; derived: ImageItem[] }>(`/images/${imageId}/processing-history`).then((r) => r.data) : Promise.resolve(null), [imageId]);
  const [op, setOp] = useState("none");
  const [params, setParams] = useState<Record<string, number | boolean | string>>({});
  const [steps, setSteps] = useState<Array<{ operation: string; params: Record<string, number | boolean | string> }>>([]);
  const [undoStack, setUndoStack] = useState<StudioSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<StudioSnapshot[]>([]);
  const [prev, setPrev] = useState<TransformPreview | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const previewRequest = useRef(0);
  const preserveParamsOnOperationChange = useRef(false);
  const [err, setErr] = useState<string | null>(null); const [msg, setMsg] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const spec = ops.data?.find((o) => o.key === op);
  useEffect(() => {
    if (op !== "none" && ops.data?.length && !ops.data.some((item) => item.key === op)) setOp("none");
  }, [ops.data, op]);
  useEffect(() => {
    if (spec) {
      if (preserveParamsOnOperationChange.current) {
        preserveParamsOnOperationChange.current = false;
      } else {
        setParams(Object.fromEntries(spec.params.map((p) => [p.name, p.default])));
      }
    } else {
      setParams({});
      preserveParamsOnOperationChange.current = false;
    }
    setPrev(null);
  }, [op, spec?.key]);

  const snapshot = (): StudioSnapshot => ({
    steps: steps.map((step) => ({ operation: step.operation, params: { ...step.params } })),
    op,
    params: { ...params }
  });

  const changeOperation = (nextOperation: string) => {
    if (nextOperation === op) return;
    // Selecting an operation applies it to the live pipeline, even when it has
    // no parameters or all its parameters are still at their defaults.
    setUndoStack((current) => [...current, snapshot()]);
    setRedoStack([]);
    if (spec) setSteps((current) => [...current, { operation: op, params: { ...params } }]);
    setOp(nextOperation);
  };

  const undo = () => {
    if (!undoStack.length) return;
    const previous = undoStack[undoStack.length - 1];
    setRedoStack((current) => [...current, snapshot()]);
    setUndoStack((current) => current.slice(0, -1));
    setSteps(previous.steps);
    preserveParamsOnOperationChange.current = true;
    setOp(previous.op);
    setParams(previous.params);
    setErr(null);
    setMsg(null);
  };

  const redo = () => {
    if (!redoStack.length) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((current) => [...current, snapshot()]);
    setRedoStack((current) => current.slice(0, -1));
    setSteps(next.steps);
    preserveParamsOnOperationChange.current = true;
    setOp(next.op);
    setParams(next.params);
    setErr(null);
    setMsg(null);
  };

  // Generate a real backend preview automatically whenever the selected operation
  // or any of its parameters changes. Debouncing prevents a request for every slider tick.
  useEffect(() => {
    // Every newly opened image starts in a neutral state: no transformation is selected.
    setOp("none");
    setParams({});
    setSteps([]);
    setUndoStack([]);
    setRedoStack([]);
    setPrev(null);
  }, [imageId]);

  useEffect(() => {
    if (!imageId || (!steps.length && !spec)) {
      setPrev(null);
      setPreviewing(false);
      return;
    }

    const requestId = ++previewRequest.current;
    setPreviewing(true);
    setPrev(null);

    const timer = window.setTimeout(async () => {
      setErr(null);
      try {
        const response = await api.post<TransformPreview>(
          `/images/${imageId}/transform`,
          { operations: [...steps, ...(spec ? [{ operation: op, params }] : [])], preview: true }
        );
        if (previewRequest.current === requestId) setPrev(response.data);
      } catch (error) {
        if (previewRequest.current === requestId) setErr(errorMessage(error));
      } finally {
        if (previewRequest.current === requestId) setPreviewing(false);
      }
    }, 300);

    return () => {
      window.clearTimeout(timer);
      if (previewRequest.current === requestId) previewRequest.current += 1;
    };
  }, [imageId, op, params, steps, spec?.key]);

  const groups = useMemo(() => { const g: Record<string, OperationSpec[]> = {}; (ops.data ?? []).forEach((o) => (g[o.group] ||= []).push(o)); return g; }, [ops.data]);

  const save = async () => {
    if (!imageId || (!steps.length && !spec)) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const response = await api.post<TransformPreview>(
        `/images/${imageId}/transform`,
        { operations: [...steps, ...(spec ? [{ operation: op, params }] : [])], preview: false }
      );
      setMsg(`New image #${response.data.image?.id} saved (original preserved, descriptors recomputed).`);
      history.reload();
    } catch (error) {
      setErr(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  const hist = prev ? prev.histograms.original.map((v, i) => ({ level: i, original: v, processed: prev.histograms.processed[i] })) : [];

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="page-header">
        <div>
          <h1 className="h1">Image Studio</h1>
          <p className="mt-1 text-sm text-text-secondary">Apply image processing transformations and extract new descriptors</p>
        </div>
        <button className="btn-secondary btn-sm" onClick={() => setPicker(true)}>
          <ImageIcon size={14} /> Choose image
        </button>
      </div>

      {picker && (
        <Modal wide onClose={() => setPicker(false)} title="Select an image">
          <ImagePicker selectedId={imageId} onSelect={(i) => { setSp({ image: String(i.id) }); setPicker(false); }} />
        </Modal>
      )}

      <ErrorBox message={err ?? ops.error ?? image.error} />
      {msg && <Notice tone="success">{msg}</Notice>}

      {(!imageId || !image.data) ? (
        <div className="flex flex-col items-center justify-center py-20">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-500">
            <Wand2 size={28} />
          </div>
          <h3 className="h3 mb-1">Select an image to process</h3>
          <p className="mb-5 text-sm text-text-secondary">Choose an image from your gallery to apply transformations.</p>
          <button className="btn-primary" onClick={() => setPicker(true)}><ImageIcon size={15} /> Choose image</button>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-3">
          {/* Controls */}
          <div className="space-y-4 lg:col-span-1">
            <div className="card-p space-y-4">
              <h2 className="h3 flex items-center gap-2"><Wand2 size={15} className="text-brand-500" /> Operation</h2>
              <div>
                <label className="label">Choose operation</label>
                <OperationDropdown
                  value={op}
                  groups={groups}
                  disabled={ops.loading || !ops.data?.length}
                  onChange={changeOperation}
                />
                {ops.error && <ErrorBox message={ops.error} />}
              </div>
              <div className="flex items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-700/60">
                <button type="button" className="btn-secondary btn-sm flex-1" onClick={undo} disabled={!undoStack.length || previewing || busy}>
                  <Undo2 size={14} /> Undo
                </button>
                <button type="button" className="btn-secondary btn-sm flex-1" onClick={redo} disabled={!redoStack.length || previewing || busy}>
                  <Redo2 size={14} /> Redo
                </button>
                <span className="text-[11px] tabular-nums text-text-muted">{steps.length + (spec ? 1 : 0)} in pipeline</span>
              </div>
            </div>
            {(steps.length > 0 || undoStack.length > 0) && (
              <div className="card-p space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-text-primary">Processing sequence</h3>
                  <button className="btn-ghost btn-sm" onClick={() => { setSteps([]); setUndoStack([]); setRedoStack([]); }}>Clear sequence</button>
                </div>
                <ol className="space-y-1 text-xs text-text-secondary">
                  {steps.map((step, index) => (
                    <li key={`${step.operation}-${index}`} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
                      <span className="font-semibold text-brand-500">{index + 1}.</span>
                      {ops.data?.find((item) => item.key === step.operation)?.label ?? step.operation}
                      <span className="ml-auto text-text-muted">kept</span>
                    </li>
                  ))}
                  <li className="flex items-center gap-2 rounded-lg border border-brand-200 px-3 py-2 dark:border-brand-500/30">
                    <span className="font-semibold text-brand-500">{steps.length + 1}.</span>
                    {spec?.label ?? op} <span className="ml-auto text-brand-500">editing</span>
                  </li>
                </ol>
              </div>
            )}
            {spec && (
              <>
                

                {spec.params.length > 0 ? (
                  <div className="card-p space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="h3 flex items-center gap-2"><SlidersHorizontal size={15} className="text-brand-500" /> Parameters</h2>
                      <button
                        type="button"
                        className="btn-ghost btn-sm"
                        onClick={() => { setPrev(null); setParams(Object.fromEntries(spec.params.map((parameter) => [parameter.name, parameter.default]))); }}
                      >
                        <RotateCcw size={12} /> Reset
                      </button>
                    </div>
                    <div className="space-y-3">
                      {spec.params.map((parameter) => (
                        <ParameterControl
                          key={parameter.name}
                          param={parameter}
                          value={params[parameter.name]}
                          onChange={(value) => { setPrev(null); setParams((current) => ({ ...current, [parameter.name]: value })); }}
                        />
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="card-p flex items-start gap-3">
                    <Info size={16} className="mt-0.5 text-text-muted" />
                    <div>
                      <h3 className="text-sm font-medium text-text-primary dark:text-slate-100">No configurable parameters</h3>
                      <p className="mt-1 text-xs text-text-muted">This operation is applied automatically to the live preview. Use Undo to remove it or Redo to restore it.</p>
                    </div>
                  </div>
                )}
              </>
            )}
            <div className="space-y-2">
              <div className="flex items-center gap-2 rounded-xl border border-brand-100 bg-brand-50/70 px-3 py-2 text-xs text-brand-700 dark:border-brand-500/20 dark:bg-brand-500/10 dark:text-brand-200">
                {previewing ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                <span>{previewing ? "Updating live preview…" : "Live preview updates automatically as you adjust parameters."}</span>
              </div>
              <button className="btn-primary w-full" disabled={busy || previewing || !prev?.processed || (!steps.length && !spec)} onClick={save}>
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                {busy ? "Saving image…" : "Save processed image"}
              </button>
            </div>
          </div>

          {/* Preview */}
          <div className="space-y-4 lg:col-span-2">
            <div className="card-p space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="h3">Live preview</h2>
                <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${previewing ? "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300" : prev?.processed ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300" : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"}`}>
                  {previewing && <Loader2 size={11} className="animate-spin" />}
                  {previewing ? "Processing" : prev?.processed ? "Up to date" : "Waiting for preview"}
                </span>
              </div>
              {image.data && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <p className="label mb-2">Original</p>
                    <ImageThumb image={image.data} full className="w-full rounded-xl" />
                  </div>
                  <div>
                    <p className="label mb-2">{steps.length || spec ? "Processed · live result" : "Preview · no operation selected"}</p>
                    {prev?.processed ? (
                      <img src={previewImageSrc(prev.processed)} alt="Live processed preview" className="w-full rounded-xl object-contain shadow-sm" />
                    ) : (
                      <div className="flex min-h-48 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/80 px-5 text-center dark:border-slate-700 dark:bg-slate-800/40">
                        {previewing ? <Loader2 size={22} className="mb-2 animate-spin text-brand-500" /> : <Eye size={22} className="mb-2 text-slate-400" />}
                        <p className="text-sm font-medium text-text-primary dark:text-slate-100">{previewing ? "Applying your settings…" : !steps.length && !spec ? "Original image — no operation selected" : "Your processed image will appear here"}</p>
                        <p className="mt-1 max-w-xs text-xs text-text-muted">{!steps.length && !spec ? "Choose an operation to start editing. Nothing is applied automatically when Studio opens." : "Change a slider, number, toggle, or dropdown. The preview is generated automatically without saving the image."}</p>
                      </div>
                    )}
                  </div>
                </div>
              )}
              {prev && hist.length > 0 && (
                <div>
                  <p className="label mb-2">Luminance histogram: original vs processed</p>
                  <div className="h-40">
                    <ResponsiveContainer>
                      <AreaChart data={hist}>
                        <CartesianGrid strokeDasharray="3 3" stroke={isDark ? "#2a3140" : "#f1f3f4"} />
                        <XAxis dataKey="level" fontSize={10} tick={{ fill: isDark ? "#94A3B8" : "#80868B" }} />
                        <YAxis fontSize={10} tick={{ fill: isDark ? "#94A3B8" : "#80868B" }} />
                        <Tooltip contentStyle={{ borderRadius: 12, fontSize: 12, background: isDark ? "#1e2433" : "#fff", border: `1px solid ${isDark ? "#374151" : "#e8f0fe"}`, color: isDark ? "#f1f5f9" : "#202124" }} />
                        <Legend />
                        <Area type="monotone" dataKey="original" stroke="#94a3b8" fill="#f1f5f9" strokeWidth={1.5} />
                        <Area type="monotone" dataKey="processed" stroke="#4285F4" fill="#E8F0FE" strokeWidth={1.5} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </div>

            {/* Processing history */}
            {history.data && (history.data.lineage.length > 0 || history.data.derived.length > 0) && (
              <div className="card-p space-y-3">
                <h2 className="h3">Processing history</h2>
                {history.data.lineage.length > 0 && (
                  <div>
                    <p className="label mb-2">Ancestor chain</p>
                    <div className="flex flex-wrap gap-2">
                      {history.data.lineage.map((img) => (
                        <Link key={img.id} to={`/studio?image=${img.id}`} className="flex items-center gap-2 rounded-xl border border-slate-100 p-2 hover:border-brand-200 hover:bg-brand-50 transition-colors">
                          <ImageThumb image={img} className="h-10 w-10 rounded-lg" />
                          <div className="text-xs"><div className="font-medium">#{img.id}</div><div className="text-text-muted">{img.operation}</div></div>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
                {history.data.derived.length > 0 && (
                  <div>
                    <p className="label mb-2">Derived images</p>
                    <div className="flex flex-wrap gap-2">
                      {history.data.derived.map((img) => (
                        <Link key={img.id} to={`/studio?image=${img.id}`} className="flex items-center gap-2 rounded-xl border border-slate-100 p-2 hover:border-brand-200 hover:bg-brand-50 transition-colors">
                          <ImageThumb image={img} className="h-10 w-10 rounded-lg" />
                          <div className="text-xs"><div className="font-medium">#{img.id}</div><div className="text-text-muted">{img.operation}</div></div>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
