import { useCallback, useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { LISTING_STATUS_LABELS, type ListingDto } from "@amatly/shared";
import { api, ApiError } from "../lib/api";
import { daysLeft, formatDate, formatPrice, pluralDays } from "../lib/format";
import { useAuth } from "../state/auth";
import { RequireAuth } from "../components/RequireAuth";
import { Button, EmptyState, ErrorState, Spinner, StatusBadge } from "../components/ui";

export function MyListingsPage() {
  return (
    <RequireAuth reason="Войдите через Telegram, чтобы увидеть свои объявления.">
      <MyListings />
    </RequireAuth>
  );
}

function MyListings() {
  const { user, logout } = useAuth();
  const loc = useLocation();
  const justSaved = (loc.state as { justSaved?: number } | null)?.justSaved;
  const [items, setItems] = useState<ListingDto[] | null>(null);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(() => {
    setError("");
    api.myListings().then(setItems).catch((e: unknown) => setError(e instanceof ApiError ? e.message : "Ошибка загрузки"));
  }, []);
  useEffect(load, [load]);

  const act = async (id: number, fn: () => Promise<unknown>) => {
    setBusyId(id);
    try {
      await fn();
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Не удалось выполнить действие");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Мои объявления</h1>
          <p className="text-sm text-slate-500">{user?.name}{user?.username ? ` · @${user.username}` : ""}</p>
        </div>
        <Button variant="ghost" onClick={() => void logout()}>Выйти</Button>
      </div>

      {justSaved && (
        <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
          Объявление отправлено на модерацию. Мы сообщим о решении в Telegram.
        </p>
      )}
      {error && <ErrorState message={error} onRetry={load} />}
      {!items && !error && <Spinner />}
      {items && items.length === 0 && (
        <EmptyState title="У вас пока нет объявлений" action={<Link to="/new" className="rounded-xl bg-brand-700 px-4 py-3 font-medium text-white">Разместить</Link>} />
      )}

      <ul className="space-y-3">
        {items?.map((l) => {
          const left = daysLeft(l.expiresAt);
          return (
            <li key={l.id} className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-start gap-3">
                {l.images[0] ? (
                  <img src={l.images[0].thumbUrl} alt="" loading="lazy" className="h-20 w-20 shrink-0 rounded-xl object-cover" />
                ) : (
                  <div className="h-20 w-20 shrink-0 rounded-xl bg-slate-100" />
                )}
                <div className="min-w-0 flex-1">
                  <StatusBadge status={l.status} label={LISTING_STATUS_LABELS[l.status]} />
                  <Link to={`/listing/${l.slug}`} className="mt-1 block truncate font-medium text-slate-900">{l.title}</Link>
                  <p className="text-sm text-slate-500">{formatPrice(l.price, l.currency)} · {l.city.name}</p>
                  {l.status === "published" && left !== null && (
                    <p className="text-xs text-slate-400">Опубликовано до {formatDate(l.expiresAt)} (ещё {pluralDays(left)})</p>
                  )}
                </div>
              </div>
              {l.status === "rejected" && l.rejectReason && (
                <p className="mt-3 rounded-lg bg-red-50 p-2 text-sm text-red-800">Причина отклонения: {l.rejectReason}</p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <Link to={`/edit/${l.id}`} className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 px-4 text-sm font-medium hover:bg-slate-100">Редактировать</Link>
                {(l.status === "rejected" || l.status === "archived") && (
                  <Button variant="secondary" className="min-h-11 py-2 text-sm" disabled={busyId === l.id} onClick={() => void act(l.id, () => api.resubmit(l.id))}>
                    Отправить на модерацию
                  </Button>
                )}
                <Button
                  variant="ghost"
                  className="min-h-11 py-2 text-sm text-red-700"
                  disabled={busyId === l.id}
                  onClick={() => {
                    if (window.confirm("Удалить объявление без возможности восстановления?")) void act(l.id, () => api.deleteListing(l.id));
                  }}
                >
                  Удалить
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
