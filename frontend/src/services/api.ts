import axios, { AxiosError } from "axios";

export const TOKEN_KEY = "cbir_token";
export const api = axios.create({ baseURL: "/api" });

api.interceptors.request.use((cfg) => {
  const t = localStorage.getItem(TOKEN_KEY);
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});
api.interceptors.response.use(
  (r) => r,
  (e: AxiosError) => {
    if (e.response?.status === 401 && !location.pathname.startsWith("/login")) {
      localStorage.removeItem(TOKEN_KEY);
      location.href = "/login";
    }
    return Promise.reject(e);
  },
);

export function errorMessage(e: unknown): string {
  const ax = e as AxiosError<{ message?: string }>;
  return ax.response?.data?.message ?? (e instanceof Error ? e.message : "Unexpected error");
}

/** <img> cannot send headers: the backend also accepts the JWT as ?token= */
export function fileUrl(path: string): string {
  const t = localStorage.getItem(TOKEN_KEY) ?? "";
  return `/api${path.replace(/^\/api/, "")}${path.includes("?") ? "&" : "?"}token=${encodeURIComponent(t)}`;
}
