import { ChangeEvent, useRef, useState } from "react";
import { FolderOpen, FolderPlus, Edit3, Trash2, ChevronRight, Images, Database, CloudUpload, X } from "lucide-react";
import ImageThumb from "../components/ImageThumb";
import { ErrorBox, Notice, Spinner, EmptyState } from "../components/ui";
import { useAsync } from "../hooks/useAsync";
import { api, errorMessage } from "../services/api";
import { Category, ImageItem, Paged } from "../types";

export default function Categories() {
  const cats = useAsync(() => api.get<{ items: Category[] }>("/categories").then((r) => r.data.items), []);
  const [selected, setSelected] = useState<Category | null>(null);
  const [name, setName] = useState(""); const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const uploadRef = useRef<HTMLInputElement>(null);
  const images = useAsync(() => selected ? api.get<Paged<ImageItem>>("/images", { params: { category_id: selected.id, per_page: 60, scope: selected.shared ? "dataset" : "mine" } }).then((r) => r.data) : Promise.resolve(null), [selected?.id]);
  const all = cats.data ?? [];
  const activeCategory = selected ? all.find((c) => c.id === selected.id) ?? selected : null;
  const act = async (fn: () => Promise<unknown>) => { setErr(null); setMsg(null); try { await fn(); cats.reload(); images.reload(); } catch (e) { setErr(errorMessage(e)); } };

  const uploadToCategory = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files?.length || !activeCategory || activeCategory.shared) return;
    const form = new FormData();
    Array.from(files).forEach((file) => form.append("files", file));
    form.append("category_ids", String(activeCategory.id));
    setErr(null); setMsg(null); setUploading(true);
    try {
      const response = await api.post("/images/upload", form);
      const uploaded = response.data.uploaded?.length ?? 0;
      const failed = response.data.errors?.length ?? 0;
      setMsg(`${uploaded} photo(s) uploaded to ${activeCategory.name}${failed ? ` · ${failed} failed` : ""}`);
      if (failed) setErr(response.data.errors.map((item: { filename: string; error: string }) => `${item.filename}: ${item.error}`).join("; "));
      cats.reload(); images.reload();
    } catch (error) {
      setErr(errorMessage(error));
    } finally {
      setUploading(false);
      if (uploadRef.current) uploadRef.current.value = "";
    }
  };

  const Node = ({ parent, depth }: { parent: number | null; depth: number }) => (
    <>{all.filter((c) => c.parent_id === parent).map((c) => (
      <div key={c.id}>
        <div
          className={`group flex items-center gap-2 rounded-xl px-3 py-2.5 cursor-pointer transition-all ${selected?.id === c.id ? "bg-brand-100 text-brand-700" : "hover:bg-slate-50"}`}
          style={{ paddingLeft: 12 + depth * 20 }}
          onClick={() => setSelected(c)}
        >
          {selected?.id === c.id ? <FolderOpen size={16} className="shrink-0 text-brand-600" /> : <FolderPlus size={16} className="shrink-0 text-text-muted" />}
          <span className="flex-1 text-sm font-medium min-w-0 truncate">{c.name}</span>
          <span className="text-xs text-text-muted">{c.image_count}</span>
          {c.shared && <span className="badge-gray text-[10px]">dataset</span>}
          {!c.shared && (
            <div className="hidden group-hover:flex gap-1" onClick={(e) => e.stopPropagation()}>
              <button className="btn-ghost p-1 rounded-lg" title="Add subcategory" onClick={() => { const n = prompt("Subcategory name"); if (n) act(() => api.post("/categories", { name: n, parent_id: c.id })); }}>
                <FolderPlus size={12} />
              </button>
              <button className="btn-ghost p-1 rounded-lg" title="Rename" onClick={() => { const n = prompt("New name", c.name); if (n) act(() => api.patch(`/categories/${c.id}`, { name: n })); }}>
                <Edit3 size={12} />
              </button>
              <button className="btn-ghost p-1 rounded-lg text-danger" title="Delete" onClick={() => { if (confirm(`Delete "${c.name}" and subcategories? Images will be kept.`)) { if (selected?.id === c.id) setSelected(null); act(() => api.delete(`/categories/${c.id}`)); } }}>
                <Trash2 size={12} />
              </button>
            </div>
          )}
          <ChevronRight size={14} className={`shrink-0 text-text-muted transition-transform ${selected?.id === c.id ? "rotate-90 text-brand-500" : ""}`} />
        </div>
        <Node parent={c.id} depth={depth + 1} />
      </div>
    ))}</>
  );

  const addCategory = (img: ImageItem, target: string) => {
    if (!target) return;
    const existing = (img.categories ?? []).map((category) => category.id);
    const next = Array.from(new Set([...existing, Number(target)]));
    act(() => api.put(`/images/${img.id}/categories`, { category_ids: next }));
  };
  const removeFromCategory = (img: ImageItem, categoryId: number) => {
    const next = (img.categories ?? []).map((category) => category.id).filter((id) => id !== categoryId);
    act(() => api.put(`/images/${img.id}/categories`, { category_ids: next }));
  };
  const mine = all.filter((c) => !c.shared);

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="page-header">
        <div>
          <h1 className="h1">Categories</h1>
          <p className="mt-1 text-sm text-text-secondary">Organize your images into collections</p>
        </div>
      </div>

      {msg && <Notice tone="success">{msg}</Notice>}
      <ErrorBox message={err ?? cats.error} />

      <div className="grid gap-5 md:grid-cols-3">
        {/* Category tree */}
        <div className="card-p space-y-4 md:col-span-1">
          <h2 className="h3 flex items-center gap-2"><FolderOpen size={16} className="text-brand-500" /> All categories</h2>
          <div className="flex gap-2">
            <input className="input" placeholder="New root category…" value={name} onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && name.trim()) act(async () => { await api.post("/categories", { name }); setName(""); }); }} />
            <button className="btn-primary btn-sm shrink-0" disabled={!name.trim()} onClick={() => act(async () => { await api.post("/categories", { name }); setName(""); })}>
              Create
            </button>
          </div>
          <div className="space-y-0.5">
            {cats.loading && !cats.data ? <Spinner size="sm" /> : all.length === 0 ? (
              <p className="py-6 text-center text-sm text-text-muted">No categories yet. Create your first one above.</p>
            ) : <Node parent={null} depth={0} />}
          </div>
        </div>

        {/* Images panel */}
        <div className="card-p md:col-span-2 min-h-64">
          {!selected ? (
            <EmptyState
              icon={<FolderOpen size={24} />}
              title="Select a category"
              description="Choose a category from the tree to browse its images."
            />
          ) : (
            <div className="space-y-4">
              <input ref={uploadRef} type="file" multiple accept="image/png,image/jpeg,image/bmp,image/webp" className="hidden" onChange={uploadToCategory} />
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-100">
                  {selected.shared ? <Database size={18} className="text-brand-600" /> : <FolderOpen size={18} className="text-brand-600" />}
                </div>
                <div>
                  <h2 className="h2">{activeCategory?.name}</h2>
                  <p className="text-xs text-text-muted">{activeCategory?.image_count ?? 0} images</p>
                </div>
                {activeCategory && !activeCategory.shared && (
                  <button className="btn-primary btn-sm ml-auto" onClick={() => uploadRef.current?.click()} disabled={uploading}>
                    <CloudUpload size={14} /> {uploading ? "Uploading…" : "Upload photos"}
                  </button>
                )}
              </div>
              {activeCategory?.shared && <Notice>Shared dataset category — read only.</Notice>}
              {images.loading ? <Spinner size="sm" /> : (
                images.data?.items.length === 0 ? (
                  <EmptyState icon={<Images size={22} />} title="No images in this category" description="Upload photos to this category or add existing photos from the gallery." />
                ) : (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {images.data?.items.map((i) => (
                      <div key={i.id} className="overflow-hidden rounded-xl border border-slate-100">
                        <ImageThumb image={i} className="aspect-square w-full" />
                        {activeCategory && !activeCategory.shared && (
                          <div className="flex items-center gap-1 border-t border-slate-100 bg-white px-2 py-1.5">
                            <select className="min-w-0 flex-1 rounded-none border-0 bg-transparent p-0 text-xs text-text-secondary focus:outline-none" value="" onChange={(e) => addCategory(i, e.target.value)}>
                              <option value="">Add to…</option>
                              {mine.filter((c) => !(i.categories ?? []).some((assigned) => assigned.id === c.id)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                            </select>
                            {(i.categories ?? []).some((assigned) => assigned.id === activeCategory.id) && (
                              <button className="btn-ghost rounded p-1 text-danger" title="Remove from this category" onClick={() => removeFromCategory(i, activeCategory.id)}>
                                <X size={13} />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
