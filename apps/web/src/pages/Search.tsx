import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ListingCard } from "../components/ListingCard";
import { Pagination } from "../components/Pagination";
import { Button, EmptyState, ErrorState, Spinner, inputCls } from "../components/ui";
import { useListings } from "../components/useListings";
import { useDictionaries } from "../state/dictionaries";

const num = (v: string | null) => {
  const n = Number(v);
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
};

export function Search() {
  const [params, setParams] = useSearchParams();
  const { categories, cities } = useDictionaries();
  const q = params.get("q") ?? "";
  const cityId = num(params.get("cityId"));
  const categoryId = num(params.get("categoryId"));
  const sort = params.get("sort") === "old" ? "old" : "new";
  const page = num(params.get("page")) ?? 1;
  const [draft, setDraft] = useState(q);
  useEffect(() => setDraft(q), [q]);

  const { data, loading, error, reload, toggleFavorite } = useListings({ q: q || undefined, cityId, categoryId, sort, page });

  const update = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!("page" in patch)) next.delete("page");
    setParams(next);
  };

  return (
    <div className="space-y-4">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          update({ q: draft.trim() || undefined });
        }}
        className="flex gap-3"
      >
        <input
          type="search"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Поиск по объявлениям"
          aria-label="Поиск по объявлениям"
          maxLength={100}
          className={`${inputCls} flex-1`}
        />
        <Button type="submit">Найти</Button>
      </form>

      <div className="grid grid-cols-2 gap-3">
        <select aria-label="Город" value={cityId ?? ""} onChange={(e) => update({ cityId: e.target.value || undefined })} className={inputCls}>
          <option value="">Все города</option>
          {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select aria-label="Категория" value={categoryId ?? ""} onChange={(e) => update({ categoryId: e.target.value || undefined })} className={inputCls}>
          <option value="">Все категории</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select aria-label="Сортировка" value={sort} onChange={(e) => update({ sort: e.target.value === "old" ? "old" : undefined })} className={`${inputCls} col-span-2`}>
          <option value="new">Сначала новые</option>
          <option value="old">Сначала старые</option>
        </select>
      </div>

      {loading && !data ? (
        <Spinner />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : data && data.items.length > 0 ? (
        <>
          <p className="text-sm text-slate-500">Найдено: {data.total}</p>
          <div className={`grid grid-cols-2 gap-3 transition-opacity ${loading ? "opacity-60" : ""}`}>
            {data.items.map((l) => <ListingCard key={l.id} item={l} onToggleFavorite={toggleFavorite} />)}
          </div>
          <Pagination page={data.page} total={data.total} pageSize={data.pageSize} onChange={(p) => update({ page: p > 1 ? String(p) : undefined })} />
        </>
      ) : (
        <EmptyState title="Ничего не найдено" hint="Попробуйте изменить запрос или убрать фильтры." action={<Button variant="secondary" onClick={() => setParams({})}>Сбросить фильтры</Button>} />
      )}
    </div>
  );
}
