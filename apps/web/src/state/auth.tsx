import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { MeDto } from "@amatly/shared";
import { api, ApiError } from "../lib/api";
import { getWebApp } from "../lib/telegram";

interface AuthState {
  user: MeDto | null;
  loading: boolean;
  loginWidget: (data: Record<string, unknown>) => Promise<void>;
  logout: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<MeDto | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const wa = getWebApp();
      try {
        if (wa) {
          wa.ready();
          wa.expand();
          // внутри Mini App входим автоматически по подписанному initData
          const me = await api.loginTelegram(wa.initData);
          if (!cancelled) setUser(me);
        } else {
          const me = await api.me();
          if (!cancelled) setUser(me);
        }
      } catch (e) {
        // 401 для гостя — штатная ситуация
        if (!(e instanceof ApiError) || (e.status !== 401 && e.status !== 403)) console.error(e);
        if (!cancelled) setUser(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const loginWidget = useCallback(async (data: Record<string, unknown>) => {
    setUser(await api.loginWidget(data));
  }, []);

  const logout = useCallback(async () => {
    await api.logout();
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, loading, loginWidget, logout }), [user, loading, loginWidget, logout]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth вне AuthProvider");
  return v;
}
