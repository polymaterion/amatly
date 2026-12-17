import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { ListingDto } from "@amatly/shared";
import { api, ApiError } from "../lib/api";
import { ListingCard } from "../components/ListingCard";
import { RequireAuth } from "../components/RequireAuth";
import { EmptyState, ErrorState, Spinner } from "../components/ui";

export function FavoritesPage() {
  return (
    <RequireAuth reason="Войдите через Telegram, чтобы сохранять объявления в избранное.">
      <Favorites />
    </RequireAuth>
  );
}

function Favorites() {
  const [items, setItems] = useState<ListingDto[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    setError("");
    api.favorites().then(setItems).catch((e: unknown) => setError(e instanceof ApiError ? e.message : "Ошибка загрузки"));
  }, []);
  useEffect(load, [load]);

  const remove = async (l: ListingDto) => {
    setItems((p) => p && p.filter((x) => x.id !== l.id));
    try {
      await api.removeFavorite(l.id);
    } catch {
      load();
    }
  };

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Избранное</h1>
      {error ? <ErrorState message={error} onRetry={load} /> : !items ? <Spinner /> : items.length === 0 ? (
        <EmptyState title="Пока пусто" hint="Нажмите ♡ на объявлении, чтобы сохранить его." action={<Link to="/search" className="rounded-xl bg-brand-700 px-4 py-3 font-medium text-white">Смотреть объявления</Link>} />
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {items.map((l) => <ListingCard key={l.id} item={{ ...l, isFavorite: true }} onToggleFavorite={remove} />)}
        </div>
      )}
    </div>
  );
}
