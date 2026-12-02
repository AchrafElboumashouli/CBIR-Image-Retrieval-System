import { ChangeEvent, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Upload, Grid2X2, List, Download, Search, Trash2, ScanSearch,
  X, Layers, Wand2, Check, Image as ImageIcon, CloudUpload, Filter,
} from "lucide-react";
import ImageThumb from "../components/ImageThumb";
import { ErrorBox, Modal, Notice, Pager, Spinner, EmptyState, SkeletonCard } from "../components/ui";
import { useAsync } from "../hooks/useAsync";
import { api, errorMessage, fileUrl } from "../services/api";
import { Category, ImageItem, Paged } from "../types";
import { bytes } from "../utils/format";

export default function Gallery() {
  const nav = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState(""); const [page, setPage] = useState(1);
  const [scope, setScope] = useState("all"); const [cat, setCat] = useState(""); const [view, setView] = useState<"grid" | "list">("grid");
  const [detail, setDetail] = useState<ImageItem | null>(null);
  const [msg, setMsg] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null);
  const [selected, setSelected] = useState<Record<number, ImageItem>>({});
  const [bulkBusy, setBulkBusy] = useState(false);
  const [uploading, setUploading] = useState(false);

  const cats = useAsync(() => api.get<{ items: Category[] }>("/categories").then((r) => r.data.items), []);
  const imgs = useAsync(
    () =>
      api.get<Paged<ImageItem>>("/images", {
        params: { q: q || undefined, page, per_page: 24, scope, category_id: cat || undefined },
      }).then((r) => r.data),
    [q, page, scope, cat]

  );
  const visible = imgs.data?.items ?? [];
  const selectedItems = Object.values(selected);
  const selectedIds = selectedItems.map((i) => i.id);
  const hasReadOnlySelection = selectedItems.some((i) => i.is_dataset);

  const toggleSelected = (image: ImageItem, checked: boolean) => {
    setSelected((old) => { const next = { ...old }; if (checked) next[image.id] = image; else delete next[image.id]; return next; });
  };
  const selectVisible = (checked: boolean) => {
    setSelected((old) => { const next = { ...old }; visible.forEach((image) => { if (checked) next[image.id] = image; else delete next[image.id]; }); return next; });
  };
  const clearSelection = () => setSelected({});

  const upload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files; if (!files?.length) return;
    const fd = new FormData();
    Array.from(files).forEach((f) => fd.append("files", f));
    if (cat) fd.append("category_id", cat);
    setErr(null); setUploading(true);
    try {
      const r = await api.post("/images/upload", fd);
      setMsg(`${r.data.uploaded.length} photo(s) uploaded successfully` + (r.data.errors.length ? ` · ${r.data.errors.length} failed` : ""));
    } catch (x) { setErr(errorMessage(x)); } finally { setUploading(false); }
    imgs.reload(); if (fileRef.current) fileRef.current.value = "";
  };

  const remove = async (i: ImageItem) => {
    if (!confirm(`Delete "${i.filename}"?`)) return;
    try { await api.delete(`/images/${i.id}`); setDetail(null); imgs.reload(); } catch (x) { setErr(errorMessage(x)); }
  };
  const download = (i: ImageItem) => { window.location.href = fileUrl(`/images/${i.id}/download`); };


  const deleteSelected = async () => {
    if (!selectedIds.length || hasReadOnlySelection) return;
    if (!confirm(`Permanently delete ${selectedIds.length} image(s)?`)) return;
    setBulkBusy(true); setErr(null); setMsg(null);
    try {
      const response = await api.delete("/images/bulk", { data: { image_ids: selectedIds } });
      setMsg(`${response.data.deleted_count} image(s) deleted.`);
      clearSelection(); setDetail(null); imgs.reload();
    } catch (x) { setErr(errorMessage(x)); } finally { setBulkBusy(false); }
  };

  const downloadSelected = async () => {
    if (!selectedIds.length) return;
    setBulkBusy(true); setErr(null);
    try {
      const response = await api.post("/images/bulk/download", { image_ids: selectedIds }, { responseType: "blob" });
      const url = window.URL.createObjectURL(new Blob([response.data], { type: "application/zip" }));
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = "pixelvault_export.zip";
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
      setMsg(`ZIP created with ${selectedIds.length} image(s).`);
    } catch (x) { setErr(errorMessage(x)); } finally { setBulkBusy(false); }
  };

  const assign = async (i: ImageItem, ids: number[]) => {
    try { const r = await api.put<ImageItem>(`/images/${i.id}/categories`, { category_ids: ids }); setDetail(r.data); imgs.reload(); } catch (x) { setErr(errorMessage(x)); }
  };
  const mine = (cats.data ?? []).filter((c) => !c.shared);

  return (
    <div className="space-y-5 animate-fade-up">

      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="h1">Photo Gallery</h1>
          <p className="mt-1 text-sm text-text-secondary dark:text-slate-400">
            {imgs.data?.total ?? 0} photos
          </p>
        </div>
        <div className="flex gap-2">
          <input
            ref={fileRef}
            type="file"
            multiple
            accept="image/png,image/jpeg,image/bmp,image/webp"
            className="hidden"
            onChange={upload}
          />
          <button className="btn-primary" onClick={() => fileRef.current?.click()} disabled={uploading}>
            {uploading
              ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
              : <CloudUpload size={16} />}
            Upload photos
          </button>
        </div>
      </div>

      {msg && <Notice tone="success"><Check size={14} className="inline mr-1" />{msg}</Notice>}
      <ErrorBox message={err ?? imgs.error} />

      {/* Filters */}
      <div className="card-p flex flex-wrap items-center gap-3">
        <div className="relative min-w-48 flex-1">

          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
          <input
            className="input pl-9"
            placeholder="Search by filename…"
            value={q}
            onChange={(e) => { setQ(e.target.value); setPage(1); clearSelection(); }}
          />
        </div>
        <div className="flex items-center gap-2">
          <Filter size={14} className="text-text-muted dark:text-slate-500 shrink-0" />
          <select
            className="input w-36"
            value={scope}
            onChange={(e) => { setScope(e.target.value); setPage(1); clearSelection(); }}
          >
            <option value="all">All photos</option>
            <option value="mine">My photos</option>
            <option value="dataset">Dataset</option>
          </select>
          <select
            className="input w-44"
            value={cat}
            onChange={(e) => { setCat(e.target.value); setPage(1); clearSelection(); }}
          >
            <option value="">All categories</option>
            {(cats.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.parent_id ? "↳ " : ""}{c.name} ({c.image_count})
              </option>
            ))}
          </select>
        </div>

        <div className="ml-auto flex gap-1 rounded-xl border border-slate-200 dark:border-slate-700/70 p-0.5">
          <button
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition-all ${view === "grid" ? "bg-brand-500 text-white shadow-sm" : "text-text-muted hover:text-text-primary dark:text-slate-500 dark:hover:text-slate-200"}`}
            onClick={() => setView("grid")}
          >
            <Grid2X2 size={15} />
          </button>
          <button
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition-all ${view === "list" ? "bg-brand-500 text-white shadow-sm" : "text-text-muted hover:text-text-primary dark:text-slate-500 dark:hover:text-slate-200"}`}
            onClick={() => setView("list")}
          >
            <List size={15} />
          </button>
        </div>
      </div>

      {/* Bulk actions bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-brand-200 dark:border-brand-500/30 bg-brand-50 dark:bg-brand-500/10 px-4 py-3 animate-scale-in">
          <span className="font-medium text-sm text-brand-700 dark:text-brand-400">
            {selectedIds.length} selected
          </span>
          <div className="ml-auto flex flex-wrap gap-2">
            <button className="btn-secondary btn-sm" onClick={() => selectVisible(true)}>Select page</button>
            <button className="btn-secondary btn-sm" disabled={bulkBusy} onClick={downloadSelected}>
              <Download size={13} /> Download ZIP
            </button>
            <button
              className="btn-danger btn-sm"
              disabled={bulkBusy || hasReadOnlySelection}
              onClick={deleteSelected}
            >

              <Trash2 size={13} /> Delete
            </button>
            <button className="btn-ghost btn-sm" onClick={clearSelection}><X size={13} /> Clear</button>
          </div>
          {hasReadOnlySelection && (
            <p className="w-full text-xs text-amber-700 dark:text-amber-400">
              Selection includes dataset images (read-only) — bulk delete is disabled.
            </p>
          )}
        </div>
      )}

      {selectedIds.length === 0 && visible.length > 0 && (
        <div className="flex justify-end">
          <button className="btn-ghost btn-sm text-xs" onClick={() => selectVisible(true)}>
            Select all on this page
          </button>
        </div>
      )}

      {/* Grid */}
      {imgs.loading && !imgs.data ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 12 }).map((_, i) => <SkeletonCard key={i} />)}
        </div>
      ) : imgs.data && imgs.data.items.length === 0 ? (
        <EmptyState
          icon={<ImageIcon size={28} />}
          title="No photos found"
          description="Upload your first photo or adjust the filters above."
          action={
            <button className="btn-primary" onClick={() => fileRef.current?.click()}>

              <CloudUpload size={15} /> Upload photos
            </button>
          }
        />
      ) : view === "grid" ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 stagger">
          {visible.map((i) => (
            <div
              key={i.id}
              className={`group relative overflow-hidden rounded-xl bg-slate-100 dark:bg-[#1a2235] cursor-pointer transition-all duration-200 ${
                selected[i.id] ? "ring-2 ring-brand-500 ring-offset-1" : "hover:shadow-card-hover"
              }`}
            >
              {/* Checkbox */}
              <label
                className="absolute left-2 top-2 z-20 opacity-0 group-hover:opacity-100 transition-opacity"
                onClick={(e) => e.stopPropagation()}
              >
                <input
                  type="checkbox"
                  className="hidden"
                  checked={!!selected[i.id]}
                  onChange={(e) => toggleSelected(i, e.target.checked)}
                />
                <div
                  className={`flex h-5 w-5 items-center justify-center rounded-full border-2 shadow-sm transition-all ${
                    selected[i.id]
                      ? "border-brand-500 bg-brand-500"
                      : "border-white bg-white/90 dark:bg-black/50"
                  }`}
                >
                  {selected[i.id] && <Check size={11} className="text-white" />}

                </div>
              </label>

              <button className="block w-full" onClick={() => setDetail(i)}>
                <ImageThumb image={i} className="aspect-square w-full" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200" />
                <div className="absolute bottom-0 left-0 right-0 p-2 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                  <p className="truncate text-xs text-white/90">{i.filename}</p>
                </div>
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="card overflow-hidden p-0">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-100 dark:border-slate-800/60 bg-slate-50 dark:bg-[#1a2235]">
              <tr>
                <th className="px-4 py-3">
                  <input
                    type="checkbox"
                    className="rounded"
                    checked={visible.length > 0 && visible.every((i) => !!selected[i.id])}
                    onChange={(e) => selectVisible(e.target.checked)}
                  />
                </th>
                {["Preview", "Name", "Dimensions", "Format", "Size", "Categories"].map((h) => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-medium text-text-secondary dark:text-slate-400">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50 dark:divide-slate-800/60">

              {visible.map((i) => (
                <tr
                  key={i.id}
                  className={`hover:bg-slate-50 dark:hover:bg-[#1a2235] transition-colors ${
                    selected[i.id] ? "bg-brand-50 dark:bg-brand-500/10" : ""
                  }`}
                >
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      className="rounded"
                      checked={!!selected[i.id]}
                      onChange={(e) => toggleSelected(i, e.target.checked)}
                    />
                  </td>
                  <td className="px-4 py-3">
                    <button onClick={() => setDetail(i)}>
                      <ImageThumb image={i} className="h-10 w-14 rounded-lg" />
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      className="text-left font-medium text-text-primary dark:text-slate-200 hover:text-brand-600 dark:hover:text-brand-400 transition-colors"
                      onClick={() => setDetail(i)}
                    >
                      {i.filename}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-text-secondary dark:text-slate-400">{i.width}×{i.height}</td>
                  <td className="px-4 py-3"><span className="badge-gray">{i.format}</span></td>
                  <td className="px-4 py-3 text-text-secondary dark:text-slate-400">{bytes(i.file_size)}</td>
                  <td className="px-4 py-3 text-text-secondary dark:text-slate-400 text-xs">

                    {i.categories?.map((c) => c.name).join(", ") || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {imgs.data && <Pager page={imgs.data.page} pages={imgs.data.pages} onChange={(next) => setPage(next)} />}

      {/* Detail modal */}
      {detail && (
        <Modal onClose={() => setDetail(null)} wide>
          <div className="grid gap-6 md:grid-cols-2">
            <div className="overflow-hidden rounded-xl bg-slate-100 dark:bg-[#1a2235]">
              <ImageThumb image={detail} full className="w-full" />
            </div>
            <div className="space-y-4 text-sm">
              <h2 className="h2 break-all">{detail.filename}</h2>
              <div className="flex flex-wrap gap-2">
                <span className="badge-gray">{detail.width}×{detail.height} px</span>
                <span className="badge-gray">{detail.format}</span>
                <span className="badge-gray">{bytes(detail.file_size)}</span>
                {detail.is_dataset && <span className="badge-blue">Dataset</span>}
              </div>
              {detail.is_dataset && <Notice>Shared dataset image (read-only).</Notice>}
              {detail.parent_id && (
                <div className="text-text-secondary dark:text-slate-400">
                  Derived from image #{detail.parent_id} via <strong>{detail.operation}</strong>
                </div>
              )}

              {!detail.is_dataset && (
                <div>
                  <label className="label">Categories</label>
                  <select
                    multiple
                    className="input h-28"
                    value={(detail.categories ?? []).map((c) => String(c.id))}
                    onChange={(e) =>
                      assign(detail, Array.from(e.target.selectedOptions).map((o) => Number(o.value)))
                    }
                  >
                    {mine.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  {mine.length === 0 && (
                    <p className="mt-1 text-xs text-text-muted dark:text-slate-500">Create categories first.</p>
                  )}
                </div>
              )}
              {detail.is_dataset && (
                <div className="text-text-secondary dark:text-slate-400">
                  Categories: {detail.categories?.map((c) => c.name).join(", ") || "—"}
                </div>
              )}
              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  className="btn-primary btn-sm"
                  onClick={() =>
                    api
                      .post("/search/simple", { image_id: detail.id, top_k: 20 })
                      .then((r) => nav(`/search/${r.data.session_id}`))
                      .catch((x) => setErr(errorMessage(x)))
                  }

                >
                  <ScanSearch size={13} /> Find similar
                </button>
                <Link className="btn-secondary btn-sm" to={`/features?image=${detail.id}`}>
                  <Layers size={13} /> Descriptors
                </Link>
                <Link className="btn-secondary btn-sm" to={`/studio?image=${detail.id}`}>
                  <Wand2 size={13} /> Process
                </Link>
                <button className="btn-secondary btn-sm" onClick={() => download(detail)}>
                  <Download size={13} /> Download
                </button>
                {!detail.is_dataset && (
                  <button className="btn-danger btn-sm" onClick={() => remove(detail)}>
                    <Trash2 size={13} /> Delete
                  </button>
                )}
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
