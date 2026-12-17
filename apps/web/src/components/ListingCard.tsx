import { Link } from "react-router-dom";
import type { ListingDto } from "@amatly/shared";
import { formatDate, formatPrice } from "../lib/format";

export function ListingCard({ item, onToggleFavorite }: { item: ListingDto; onToggleFavorite?: (l: ListingDto) => void }) {
  const img = item.images[0];
  return (
    <article className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <Link to={`/listing/${item.slug}`} className="block focus-visible:outline-2 focus-visible:outline-brand-700">
        <div className="aspect-[4/3] w-full bg-slate-100">
          {img ? (
            <img
              src={img.thumbUrl}
              alt={item.title}
              loading="lazy"
              decoding="async"
              width={400}
              height={300}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-slate-400">Нет фото</div>
          )}
        </div>
        <div className="p-3">
          <p className="text-lg font-semibold text-slate-900">{formatPrice(item.price, item.currency)}</p>
          <h3 className="mt-1 line-clamp-2 text-base text-slate-800">{item.title}</h3>
          <p className="mt-2 text-sm text-slate-500">
            {item.city.name} · {item.category.name}
          </p>
          {item.publishedAt && <p className="text-xs text-slate-400">{formatDate(item.publishedAt)}</p>}
        </div>
      </Link>
      {onToggleFavorite && (
        <button
          type="button"
          onClick={() => onToggleFavorite(item)}
          aria-label={item.isFavorite ? "Убрать из избранного" : "Добавить в избранное"}
          aria-pressed={Boolean(item.isFavorite)}
          className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-xl shadow"
        >
          <span aria-hidden>{item.isFavorite ? "♥" : "♡"}</span>
        </button>
      )}
    </article>
  );
}
