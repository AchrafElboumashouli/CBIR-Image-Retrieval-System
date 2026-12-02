import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CloudUpload, ScanSearch, Sparkles, Loader2, Images, Upload, X, Sliders } from "lucide-react";
import ImagePicker from "../components/ImagePicker";
import ImageThumb from "../components/ImageThumb";
import { ErrorBox, Notice } from "../components/ui";
import { api, errorMessage } from "../services/api";
import { ImageItem } from "../types";

export default function Search() {
  const nav = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"gallery" | "upload">("gallery");
  const [sel, setSel] = useState<ImageItem | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const [k, setK] = useState(20);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);

  const ready = mode === "gallery" ? !!sel : !!file;

  const setUploadFile = (f: File) => {
    setFile(f);
    setFilePreview(URL.createObjectURL(f));
  };

  const go = async () => {
    setBusy(true); setErr(null);
    try {

      let r;
      if (mode === "gallery") {
        r = await api.post("/search/simple", { image_id: sel!.id, top_k: k });
      } else {
        const fd = new FormData();
        fd.append("query", file!);
        fd.append("top_k", String(k));
        r = await api.post("/search/simple", fd);
      }
      nav(`/search/${r.data.session_id}`);
    } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault(); setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f && f.type.startsWith("image/")) { setMode("upload"); setUploadFile(f); }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <Notice>
        Initial search uses equal feature weights (w<sub>i</sub> = 1). After viewing results, use{" "}
        <strong>Type-1 Re-weighting</strong> to refine based on your feedback.
      </Notice>

      <div className="card-p space-y-5">
        {/* Mode tabs */}
        <div className="flex gap-1 rounded-xl bg-slate-100 dark:bg-slate-800/60 p-1 w-fit">
          {[
            { id: "gallery", label: "From gallery", icon: Images },
            { id: "upload", label: "Upload query", icon: Upload },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setMode(id as "gallery" | "upload")}
              className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-all ${
                mode === id

                  ? "bg-white dark:bg-slate-700 shadow-sm text-text-primary dark:text-slate-100"
                  : "text-text-secondary dark:text-slate-400 hover:text-text-primary dark:hover:text-slate-200"
              }`}
            >
              <Icon size={15} />
              {label}
            </button>
          ))}
        </div>

        {mode === "gallery" ? (
          <ImagePicker selectedId={sel?.id} onSelect={setSel} />
        ) : (
          <div
            className={`relative cursor-pointer rounded-2xl border-2 border-dashed p-10 text-center transition-all ${
              dragging
                ? "border-brand-500 bg-brand-50 dark:bg-brand-500/10"
                : "border-slate-200 dark:border-slate-700 hover:border-brand-300 dark:hover:border-brand-500/60 hover:bg-brand-50/50 dark:hover:bg-brand-500/5"
            }`}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileRef.current?.click()}
          >
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/bmp,image/webp"
              className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) setUploadFile(f); }}
            />
            {filePreview ? (

              <div className="space-y-3">
                <div className="relative mx-auto w-fit">
                  <img
                    src={filePreview}
                    alt="Query"
                    className="mx-auto h-48 rounded-xl object-contain shadow-md"
                  />
                  <button
                    className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-danger text-white shadow-sm hover:brightness-110 transition-all"
                    onClick={(e) => { e.stopPropagation(); setFile(null); setFilePreview(null); }}
                  >
                    <X size={12} />
                  </button>
                </div>
                <p className="text-sm font-medium text-text-primary dark:text-slate-200">{file?.name}</p>
              </div>
            ) : (
              <div>
                <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-100 dark:bg-brand-500/15">
                  <CloudUpload size={26} className="text-brand-500" />
                </div>
                <p className="mb-1 text-sm font-medium text-text-primary dark:text-slate-200">
                  Drag your query image here
                </p>
                <p className="text-xs text-text-muted dark:text-slate-500">
                  or click to browse — PNG, JPG, BMP, WebP
                </p>
              </div>
            )}
          </div>
        )}


        {/* Selected preview (gallery mode) */}
        {mode === "gallery" && sel && (
          <div className="flex items-center gap-4 rounded-xl border border-brand-200 dark:border-brand-500/30 bg-brand-50 dark:bg-brand-500/10 px-4 py-3 animate-scale-in">
            <ImageThumb image={sel} className="h-14 w-14 rounded-xl" />
            <div>
              <p className="text-xs text-text-muted dark:text-slate-500">Query image</p>
              <p className="font-medium text-text-primary dark:text-slate-200">{sel.filename}</p>
            </div>
          </div>
        )}

        {/* Parameters */}
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label className="label flex items-center gap-1.5">
              <Sliders size={12} /> Top-K results
            </label>
            <div className="flex items-center gap-3">
              <input
                className="input w-24"
                type="number"
                min={1}
                max={200}
                value={k}
                onChange={(e) => setK(Number(e.target.value))}
              />
              <span className="text-sm font-semibold text-brand-600 dark:text-brand-400 w-6">{k}</span>
            </div>
          </div>
          <button
            className="btn-primary py-2.5 px-6"
            disabled={!ready || busy || k < 1 || k > 200}

            onClick={go}
          >
            {busy ? (
              <><Loader2 size={16} className="animate-spin" /> Searching…</>
            ) : (
              <><ScanSearch size={16} /> Run AI Search</>
            )}
          </button>
        </div>

        <ErrorBox message={err} />
      </div>
    </div>
  );
}
