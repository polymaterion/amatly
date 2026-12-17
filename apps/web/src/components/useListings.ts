import { useCallback, useEffect, useRef, useState } from "react";
import type { ListingDto, ListingsPageDto } from "@amatly/shared";
import { api, ApiError, type ListingFilters } from "../lib/api";
import { useAuth } from "../state/auth";

export function useListings(filters: ListingFilters) {
  const [data, setData] = useState<ListingsPageDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const seq = useRef(0);
  const { user } = useAuth();
  const key = JSON.stringify(filters);

  const load = useCallback(() => {
    const my = ++seq.current;
    setLoading(true);
    setError("");
    api
      .listings(JSON.parse(key))
      .then((d) => {
        if (my === seq.current) setData(d);
      })
      .catch((e: unknown) => {
        if (my === seq.current) setError(e instanceof ApiError ? e.message : "Не удалось загрузить объявления");
      })
      .finally(() => {
        if (my === seq.current) setLoading(false);
      });
  }, [key]);

  // перезагружаем и при смене пользователя, чтобы обновился признак «избранное»
  useEffect(load, [load, user?.id]);

  const toggleFavorite = useCallback(
    async (l: ListingDto) => {
      if (!user) return false;
      const next = !l.isFavorite;
      setData((d) => d && { ...d, items: d.items.map((x) => (x.id === l.id ? { ...x, isFavorite: next } : x)) });
      try {
        if (next) await api.addFavorite(l.id);
        else await api.removeFavorite(l.id);
      } catch {
        setData((d) => d && { ...d, items: d.items.map((x) => (x.id === l.id ? { ...x, isFavorite: !next } : x)) });
      }
      return true;
    },
    [user],
  );

  return { data, loading, error, reload: load, toggleFavorite };
}
