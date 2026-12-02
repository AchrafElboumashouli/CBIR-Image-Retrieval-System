import { useState } from "react";
import { Search } from "lucide-react";
import { useAsync } from "../hooks/useAsync";
import { api } from "../services/api";
import { ImageItem, Paged } from "../types";
import ImageThumb from "./ImageThumb";
import { ErrorBox, Pager, Spinner } from "./ui";

export default function ImagePicker({ selectedId, onSelect }: { selectedId?: number | null; onSelect: (i: ImageItem) => void }) {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [scope, setScope] = useState("all");
  const { data, loading, error } = useAsync(
    () => api.get<Paged<ImageItem>>("/images", { params: { q: q || undefined, page, per_page: 18, scope } }).then((r) => r.data),
    [q, page, scope],
  );
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
          <input className="input pl-9" placeholder="Search by filename…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        </div>
        <select className="input w-36" value={scope} onChange={(e) => { setScope(e.target.value); setPage(1); }}>
          <option value="all">All</option>
          <option value="mine">Mine</option>
          <option value="dataset">Dataset</option>
        </select>
      </div>
      <ErrorBox message={error} />
      {loading && !data ? <Spinner /> : (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {data?.items.map((i) => (
            <button key={i.id} onClick={() => onSelect(i)}
              className={`group relative overflow-hidden rounded-xl border-2 transition-all duration-150 ${selectedId === i.id ? "border-brand-500 shadow-md" : "border-transparent hover:border-brand-200"}`}
              title={i.filename}
            >
              <ImageThumb image={i} className="aspect-square w-full" />
              {selectedId === i.id && (
                <div className="absolute inset-0 bg-brand-500/10 flex items-center justify-center">
                  <div className="rounded-full bg-brand-500 p-1"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3"><polyline points="20 6 9 17 4 12" /></svg></div>
                </div>
              )}
            </button>
          ))}
        </div>
      )}
      {data && <Pager page={data.page} pages={data.pages} onChange={setPage} />}
    </div>
  );
}
