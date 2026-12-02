import { createContext, ReactNode, useContext, useEffect, useState } from "react";
import { api, TOKEN_KEY } from "../services/api";
import { User } from "../types";

interface Ctx { user: User | null; loading: boolean; login: (u: string, p: string) => Promise<void>; register: (u: string, e: string, p: string) => Promise<void>; logout: () => void }
const AuthContext = createContext<Ctx>(null as unknown as Ctx);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(!!localStorage.getItem(TOKEN_KEY));
  useEffect(() => {
    if (!localStorage.getItem(TOKEN_KEY)) return;
    api.get<User>("/auth/me").then((r) => setUser(r.data)).catch(() => localStorage.removeItem(TOKEN_KEY)).finally(() => setLoading(false));
  }, []);
  const store = (d: { access_token: string; user: User }) => { localStorage.setItem(TOKEN_KEY, d.access_token); setUser(d.user); };
  return (
    <AuthContext.Provider value={{
      user, loading,
      login: async (username, password) => store((await api.post("/auth/login", { username, password })).data),
      register: async (username, email, password) => store((await api.post("/auth/register", { username, email, password })).data),
      logout: () => { localStorage.removeItem(TOKEN_KEY); setUser(null); },
    }}>{children}</AuthContext.Provider>
  );
}
