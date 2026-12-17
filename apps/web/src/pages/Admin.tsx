import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { LISTING_STATUS, LISTING_STATUS_LABELS, REPORT_REASON_LABELS, type CategoryDto, type CityDto, type ListingDto } from "@amatly/shared";
import { api, ApiError, type AdminReport, type AdminUser } from "../lib/api";
import { useAuth } from "../state/auth";
import { RequireAuth } from "../components/RequireAuth";
import { Button, EmptyState, ErrorState, Spinner, StatusBadge, inputCls } from "../components/ui";

type Tab = "listings" | "reports" | "users" | "cities" | "categories";
const TABS: [Tab, string][] = [["listings", "Объявления"], ["reports", "Жалобы"], ["users", "Пользователи"], ["cities", "Города"], ["categories", "Категории"]];

export function AdminPage() {
  return (
    <RequireAuth reason="Войдите под учётной записью администратора.">
      <AdminGate />
    </RequireAuth>
  );
}

function AdminGate() {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>("listings");
  if (user?.role !== "admin") return <ErrorState message="Доступ только для администраторов" />;
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Администрирование</h1>
      <div role="tablist" className="flex gap-2 overflow-x-auto pb-1">
        {TABS.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`min-h-11 shrink-0 rounded-xl px-4 text-sm font-medium ${tab === k ? "bg-brand-700 text-white" : "bg-white border border-slate-300"}`}>
            {label}
          </button>
        ))}
      </div>
      {tab === "listings" && <AdminListings />}
      {tab === "reports" && <AdminReports />}
      {tab === "users" && <AdminUsers />}
      {tab === "cities" && <Dictionary kind="city" />}
      {tab === "categories" && <Dictionary kind="category" />}
    </div>
  );
}

function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(() => {
    setError("");
    fn().then(setData).catch((e: unknown) => setError(e instanceof ApiError ? e.message : "Ошибка загрузки"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(load, [load]);
  return { data, error, reload: load, setError };
}

function AdminListings() {
  const [status, setStatus] = useState<string>("pending");
  const [page, setPage] = useState(1);
  const { data, error, reload, setError } = useAsync(() => api.admin.listings(status || undefined, page), [status, page]);
  const [rejecting, setRejecting] = useState<ListingDto | null>(null);
  const [comment, setComment] = useState("");

  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Не удалось выполнить действие");
    }
  };

  return (
    <div className="space-y-3">
      <select aria-label="Статус" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className={inputCls}>
        <option value="">Все статусы</option>
        {LISTING_STATUS.map((s) => <option key={s} value={s}>{LISTING_STATUS_LABELS[s]}</option>)}
      </select>
      {error && <ErrorState message={error} onRetry={reload} />}
      {!data && !error && <Spinner />}
      {data?.items.length === 0 && <EmptyState title="Нет объявлений" />}
      <ul className="space-y-3">
        {data?.items.map((l) => (
          <li key={l.id} className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <StatusBadge status={l.status} label={LISTING_STATUS_LABELS[l.status]} />
                <Link to={`/listing/${l.slug}`} className="mt-1 block font-medium">{l.title}</Link>
                <p className="text-sm text-slate-500">#{l.id} · {l.author.name} · {l.city.name} · {l.category.name}</p>
              </div>
              {l.images[0] && <img src={l.images[0].thumbUrl} alt="" className="h-16 w-16 rounded-lg object-cover" />}
            </div>
            <p className="mt-2 line-clamp-3 text-sm text-slate-700">{l.description}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {l.status === "pending" && (
                <>
                  <Button className="min-h-11 py-2 text-sm" onClick={() => void run(() => api.admin.approve(l.id))}>Одобрить</Button>
                  <Button variant="secondary" className="min-h-11 py-2 text-sm" onClick={() => { setRejecting(l); setComment(""); }}>Отклонить</Button>
                </>
              )}
              <Button variant="ghost" className="min-h-11 py-2 text-sm text-red-700" onClick={() => { if (window.confirm(`Удалить объявление #${l.id}?`)) void run(() => api.admin.remove(l.id)); }}>Удалить</Button>
            </div>
          </li>
        ))}
      </ul>
      {data && data.total > data.pageSize && (
        <div className="flex justify-between">
          <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Назад</Button>
          <Button variant="secondary" disabled={page * data.pageSize >= data.total} onClick={() => setPage(page + 1)}>Далее</Button>
        </div>
      )}
      {rejecting && (
        <div role="dialog" aria-label="Отклонение" className="fixed inset-0 z-30 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div className="w-full max-w-md space-y-3 rounded-2xl bg-white p-4">
            <h2 className="font-semibold">Причина отклонения</h2>
            <p className="text-sm text-slate-500">Автор увидит её в профиле и в Telegram.</p>
            <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={4} maxLength={500} className={inputCls} autoFocus />
            <div className="flex gap-2">
              <Button variant="danger" disabled={comment.trim().length < 3} onClick={() => { const r = rejecting; setRejecting(null); void run(() => api.admin.reject(r.id, comment.trim())); }}>Отклонить</Button>
              <Button variant="secondary" onClick={() => setRejecting(null)}>Отмена</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function AdminReports() {
  const { data, error, reload, setError } = useAsync<AdminReport[]>(() => api.admin.reports("open"), []);
  const run = async (fn: () => Promise<unknown>) => {
    try { await fn(); reload(); } catch (e) { setError(e instanceof ApiError ? e.message : "Ошибка"); }
  };
  return (
    <div className="space-y-3">
      {error && <ErrorState message={error} onRetry={reload} />}
      {!data && !error && <Spinner />}
      {data?.length === 0 && <EmptyState title="Открытых жалоб нет" />}
      <ul className="space-y-3">
        {data?.map((r) => (
          <li key={r.id} className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="font-medium">{REPORT_REASON_LABELS[r.reason as keyof typeof REPORT_REASON_LABELS] ?? r.reason}</p>
            <Link to={`/listing/${r.listingId}`} className="text-sm text-brand-700 underline">#{r.listingId} {r.listingTitle}</Link>
            {r.comment && <p className="mt-1 text-sm text-slate-700">{r.comment}</p>}
            <div className="mt-3 flex gap-2">
              <Button className="min-h-11 py-2 text-sm" onClick={() => void run(() => api.admin.resolveReport(r.id))}>Обработана</Button>
              <Button variant="secondary" className="min-h-11 py-2 text-sm" onClick={() => void run(() => api.admin.dismissReport(r.id))}>Отклонить жалобу</Button>
              <Button variant="ghost" className="min-h-11 py-2 text-sm text-red-700" onClick={() => { if (window.confirm(`Удалить объявление #${r.listingId}?`)) void run(async () => { await api.admin.remove(r.listingId); }); }}>Удалить объявление</Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AdminUsers() {
  const { data, error, reload, setError } = useAsync<AdminUser[]>(() => api.admin.users(), []);
  const run = async (fn: () => Promise<unknown>) => {
    try { await fn(); reload(); } catch (e) { setError(e instanceof ApiError ? e.message : "Ошибка"); }
  };
  return (
    <div className="space-y-3">
      {error && <ErrorState message={error} onRetry={reload} />}
      {!data && !error && <Spinner />}
      <ul className="space-y-2">
        {data?.map((u) => (
          <li key={u.id} className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3">
            <div className="min-w-0">
              <p className="truncate font-medium">{u.name}{u.role === "admin" && " 👑"}</p>
              <p className="text-xs text-slate-500">{u.username ? `@${u.username} · ` : ""}tg {u.telegramId}{u.status === "blocked" ? " · заблокирован" : ""}</p>
            </div>
            {u.role !== "admin" && (u.status === "active" ? (
              <Button variant="secondary" className="min-h-11 py-2 text-sm" onClick={() => { if (window.confirm(`Заблокировать ${u.name}?`)) void run(() => api.admin.block(u.id)); }}>Блокировать</Button>
            ) : (
              <Button variant="secondary" className="min-h-11 py-2 text-sm" onClick={() => void run(() => api.admin.unblock(u.id))}>Разблокировать</Button>
            ))}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Dictionary({ kind }: { kind: "city" | "category" }) {
  const isCity = kind === "city";
  const { data, error, reload, setError } = useAsync<(CityDto | CategoryDto)[]>(
    () => (isCity ? api.admin.cities() : api.admin.categories()),
    [kind],
  );
  const [name, setName] = useState("");
  const run = async (fn: () => Promise<unknown>) => {
    try { await fn(); reload(); } catch (e) { setError(e instanceof ApiError ? e.message : "Ошибка"); }
  };
  const add = async () => {
    const n = name.trim();
    if (n.length < 2) return;
    await run(async () => {
      if (isCity) await api.admin.addCity(n);
      else await api.admin.addCategory(n);
      setName("");
    });
  };
  return (
    <div className="space-y-3">
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={isCity ? "Новый город" : "Новая категория"} className={`${inputCls} flex-1`} maxLength={80} />
        <Button type="submit">Добавить</Button>
      </form>
      {error && <ErrorState message={error} onRetry={reload} />}
      {!data && !error && <Spinner />}
      <ul className="space-y-2">
        {data?.map((d) => (
          <li key={d.id} className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3">
            <span className={d.isActive ? "" : "text-slate-400 line-through"}>{d.name}</span>
            <div className="flex gap-2">
              <Button variant="secondary" className="min-h-11 py-2 text-sm" onClick={() => void run(() => (isCity ? api.admin.patchCity(d.id, { isActive: !d.isActive }) : api.admin.patchCategory(d.id, { isActive: !d.isActive })))}>
                {d.isActive ? "Отключить" : "Включить"}
              </Button>
              <Button variant="ghost" className="min-h-11 py-2 text-sm text-red-700" onClick={() => { if (window.confirm(`Удалить «${d.name}»?`)) void run(() => (isCity ? api.admin.deleteCity(d.id) : api.admin.deleteCategory(d.id))); }}>Удалить</Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
