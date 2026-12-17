import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ListingCard } from "../components/ListingCard";
import { Button, EmptyState, ErrorState, Spinner, inputCls } from "../components/ui";
import { useListings } from "../components/useListings";
import { useDictionaries } from "../state/dictionaries";
import { useSelectedCity } from "../state/city";
import { getWebApp } from "../lib/telegram";

const BOT = import.meta.env.VITE_TELEGRAM_BOT_USERNAME as string | undefined;

export function Home() {
  const nav = useNavigate();
  const { categories, cities } = useDictionaries();
  const [cityId, setCityId] = useSelectedCity();
  const [q, setQ] = useState("");
  const { data, loading, error, reload, toggleFavorite } = useListings({ cityId });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const p = new URLSearchParams();
    if (q.trim()) p.set("q", q.trim());
    if (cityId) p.set("cityId", String(cityId));
    nav(`/search?${p}`);
  };

  return (
    <div className="space-y-6">
      <form onSubmit={submit} className="space-y-3" role="search">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Что вы ищете?"
          aria-label="Поиск объявлений"
          maxLength={100}
          className={inputCls}
        />
        <div className="flex gap-3">
          <select
            aria-label="Город"
            value={cityId ?? ""}
            onChange={(e) => setCityId(e.target.value ? Number(e.target.value) : undefined)}
            className={`${inputCls} flex-1`}
          >
            <option value="">Все города</option>
            {cities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <Button type="submit">Найти</Button>
        </div>
      </form>

      <section aria-labelledby="cats">
        <h2 id="cats" className="mb-3 text-lg font-semibold">Категории</h2>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {categories.map((c) => (
            <li key={c.id}>
              <Link
                to={`/search?categoryId=${c.id}${cityId ? `&cityId=${cityId}` : ""}`}
                className="flex min-h-14 items-center justify-center rounded-xl border border-slate-200 bg-white px-2 py-3 text-center text-sm font-medium hover:bg-brand-50"
              >
                {c.name}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-3 sm:grid-cols-2">
        <Link to="/new" className="flex min-h-12 items-center justify-center rounded-xl bg-brand-700 px-4 py-3 font-medium text-white hover:bg-brand-800">
          Разместить объявление
        </Link>
        {BOT && !getWebApp() && (
          <a href={`https://t.me/${BOT}`} className="flex min-h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-3 font-medium hover:bg-slate-100">
            Открыть в Telegram
          </a>
        )}
      </div>

      <section aria-labelledby="latest">
        <h2 id="latest" className="mb-3 text-lg font-semibold">Последние объявления</h2>
        {loading && !data ? (
          <Spinner />
        ) : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : data && data.items.length > 0 ? (
          <div className="grid grid-cols-2 gap-3">
            {data.items.slice(0, 8).map((l) => (
              <ListingCard key={l.id} item={l} onToggleFavorite={toggleFavorite} />
            ))}
          </div>
        ) : (
          <EmptyState title="Пока нет объявлений" hint="Станьте первым — разместите своё объявление." />
        )}
        {data && data.total > 8 && (
          <div className="mt-4 flex justify-center">
            <Link to={`/search${cityId ? `?cityId=${cityId}` : ""}`} className="rounded-xl px-4 py-3 font-medium text-brand-700 hover:bg-brand-50">
              Все объявления ({data.total})
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}
