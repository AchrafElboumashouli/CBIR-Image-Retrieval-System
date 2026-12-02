import { ReactNode, useEffect } from "react";
import { createPortal } from "react-dom";
import { X, CheckCircle, AlertCircle, Info } from "lucide-react";

export const Spinner = ({ size = "md" }: { size?: "sm" | "md" | "lg" }) => {
  const s = size === "sm" ? "h-5 w-5" : size === "lg" ? "h-10 w-10" : "h-7 w-7";
  return (
    <div className="flex items-center justify-center py-12">
      <div className="relative">
        <div className={`${s} rounded-full border-2 border-brand-100 dark:border-brand-900/40`} />
        <div className={`absolute inset-0 ${s} animate-spin rounded-full border-2 border-transparent border-t-brand-500`} />
      </div>
    </div>
  );
};

export const ErrorBox = ({ message }: { message: string | null | undefined }) =>
  message ? (
    <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-900/15 dark:text-red-400 animate-scale-in">
      <AlertCircle size={16} className="mt-0.5 shrink-0" />
      <span>{message}</span>
    </div>
  ) : null;

export const Notice = ({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" | "success" }) => {
  const styles = {
    info: "border-brand-200 bg-brand-50 text-brand-700 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-brand-300",
    warn: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300",
    success: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400",
  };
  const icons = {
    info: <Info size={15} className="mt-0.5 shrink-0" />,

    warn: <AlertCircle size={15} className="mt-0.5 shrink-0" />,
    success: <CheckCircle size={15} className="mt-0.5 shrink-0" />,
  };
  return (
    <div className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${styles[tone]}`}>
      {icons[tone]}
      <div>{children}</div>
    </div>
  );
};

export const Stat = ({
  label, value, icon, color = "blue",
}: {
  label: string;
  value: ReactNode;
  icon?: ReactNode;
  color?: "blue" | "green" | "orange" | "purple";
}) => {
  const colors = {
    blue:   "bg-brand-100 text-brand-600 dark:bg-brand-500/20 dark:text-brand-400",
    green:  "bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400",
    orange: "bg-orange-50 text-orange-600 dark:bg-orange-900/30 dark:text-orange-400",
    purple: "bg-purple-50 text-purple-600 dark:bg-purple-900/30 dark:text-purple-400",
  };
  return (
    <div className="stat-card group cursor-default">
      <div className="flex items-center justify-between">
        <span className="stat-label group-hover:text-text-primary transition-colors">{label}</span>
        {icon && (
          <span className={`flex h-8 w-8 items-center justify-center rounded-xl transition-all group-hover:scale-110 ${colors[color]}`}>
            {icon}

          </span>
        )}
      </div>
      <div className="stat-value mt-1">{value}</div>
    </div>
  );
};

export function Modal({
  children, onClose, wide, title,
}: {
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  title?: string;
}) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[100]" onClick={onClose}>
      {/* Portal keeps the blur overlay above Gallery/Studio stacking contexts. */}
      <div
        className="fixed bottom-0 right-0 pointer-events-none"
        aria-hidden="true"
        onClick={onClose}
        style={{
          // Limit blur to the image/content canvas: keep the app header,
          // left navigation and Gallery controls crisp.
          left: "var(--sidebar-width, 196px)",
          top: "250px",
          background: "rgba(255, 255, 255, 0.08)",
          backdropFilter: "blur(10px)",
          WebkitBackdropFilter: "blur(10px)",
          transform: "translateZ(0)",
          willChange: "backdrop-filter",
        }}
      />
      <div
        className="fixed inset-0 z-[101] grid place-items-center overflow-y-auto p-4"
        style={{ minHeight: "100dvh" }}
      >
        <div
          className={`relative animate-scale-in max-h-[90vh] w-full overflow-auto rounded-2xl bg-white dark:bg-[#161d2e] shadow-modal ${wide ? "max-w-4xl" : "max-w-xl"}`}
          role="dialog"
          aria-modal="true"
          aria-label={title ?? "Dialog"}
          onClick={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            onClick={onClose}
            className="btn-ghost btn-icon absolute right-3 top-3 z-10"
            aria-label="Close popup"
            title="Close"
          >
            <X size={18} />
          </button>
          {title && (
            <div className="border-b border-slate-100 dark:border-slate-800/60 px-6 py-4 pr-14">
              <h2 className="h2">{title}</h2>
            </div>
          )}
          <div className="p-6">{children}</div>
        </div>
      </div>
    </div>,
    document.body
  );
}

export function Pager({ page, pages, onChange }: { page: number; pages: number; onChange: (p: number) => void }) {
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-center gap-2 py-4 text-sm">
      <button className="btn-secondary btn-sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        ← Previous
      </button>
      <span className="px-3 text-text-secondary dark:text-slate-400">
        Page {page} of {pages}
      </span>
      <button className="btn-secondary btn-sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>
        Next →
      </button>
    </div>
  );
}

export function SkeletonCard({ aspect = "square" }: { aspect?: "square" | "auto" }) {
  return (
    <div className={`skeleton ${aspect === "square" ? "aspect-square" : "h-40"}`} />

  );
}

export function EmptyState({
  icon, title, description, action,
}: {
  icon: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center animate-fade-up">
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-50 dark:bg-brand-500/10 text-brand-500 dark:text-brand-400">
        {icon}
      </div>
      <h3 className="h3 mb-1">{title}</h3>
      {description && (
        <p className="mb-5 max-w-sm text-sm text-text-secondary dark:text-slate-400">{description}</p>
      )}
      {action}
    </div>
  );
}
