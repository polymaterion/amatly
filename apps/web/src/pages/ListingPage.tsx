import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { LISTING_STATUS_LABELS, REPORT_REASONS, REPORT_REASON_LABELS, type ListingDto } from "@amatly/shared";
import { api, ApiError } from "../lib/api";
import { formatDate, formatPrice, daysLeft, pluralDays } from "../lib/format";
import { openTelegram, telegramLink } from "../lib/telegram";
import { useAuth } from "../state/auth";
import { Button, ErrorState, Spinner, StatusBadge, inputCls } from "../components/ui";

export function ListingPage() {
  const { slug = "" } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const [item, setItem] = useState<ListingDto | null>(null);
  const [error, setError] = useState<{ status: number; message: string } | null>(null);
  const [active, setActive] = useState(0);
  const [reporting, setReporting] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let cancelled = false;
    setItem(null);
    setError(null);
    api
      .listing(slug)
      .then((l) => !cancelled && setItem(l))
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(e instanceof ApiError ? { status: e.status, message: e.message } : { status: 0, message: "Ошибка загрузки" });
      });
    return () => {
      cancelled = true;
    };
  }, [slug, user?.id]);

  if (error) {
    return error.status === 404 ? (
      <div className="py-10 text-center">
        <h1 className="text-xl font-semibold">Объявление не найдено</h1>
        <p className="mt-2 text-slate-500">Возможно, оно удалено или срок публикации истёк.</p>
        <Link to="/" className="mt-4 inline-block text-brand-700 underline">На главную</Link>
      </div>
    ) : (
      <ErrorState message={error.message} onRetry={() => nav(0)} />
    );
  }
  if (!item) return <Spinner />;

  const isOwner = user?.id === item.author.id;
  const tg = telegramLink(item.contactUsername);
  const left = daysLeft(item.expiresAt);

  const toggleFav = async () => {
    if (!user) return setNotice("Войдите через Telegram, чтобы добавить в избранное");
    const next = !item.isFavorite;
    setItem({ ...item, isFavorite: next });
    try {
      if (next) await api.addFavorite(item.id);
      else await api.removeFavorite(item.id);
    } catch {
      setItem({ ...item, isFavorite: !next });
    }
  };

  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: item.title, url });
      else {
        await navigator.clipboard.writeText(url);
        setNotice("Ссылка скопирована");
      }
    } catch {
      /* пользователь отменил */
    }
  };

  return (
    <article className="space-y-4">
      {item.status !== "published" && (
        <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          <StatusBadge status={item.status} label={LISTING_STATUS_LABELS[item.status]} />
          {item.rejectReason && <p className="mt-2">Причина отклонения: {item.rejectReason}</p>}
          <p className="mt-1">Это объявление видно только вам{user?.role === "admin" ? " и администраторам" : ""}.</p>
        </div>
      )}

      {item.images.length > 0 ? (
        <div>
          <div className="aspect-[4/3] overflow-hidden rounded-2xl bg-slate-100">
            <img src={item.images[active]?.url} alt={item.title} className="h-full w-full object-contain" />
          </div>
          {item.images.length > 1 && (
            <ul className="mt-2 flex gap-2 overflow-x-auto pb-1">
              {item.images.map((im, i) => (
                <li key={im.id}>
                  <button
                    onClick={() => setActive(i)}
                    aria-label={`Фото ${i + 1}`}
                    aria-current={i === active}
                    className={`h-16 w-16 overflow-hidden rounded-lg border-2 ${i === active ? "border-brand-700" : "border-transparent"}`}
                  >
                    <img src={im.thumbUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="flex aspect-[4/3] items-center justify-center rounded-2xl bg-slate-100 text-slate-400">Нет фото</div>
      )}

      <div>
        <p className="text-2xl font-bold">{formatPrice(item.price, item.currency)}</p>
        <h1 className="mt-1 text-xl font-semibold">{item.title}</h1>
        <p className="mt-2 text-sm text-slate-500">
          {item.city.name} · {item.category.name}
          {item.publishedAt && ` · ${formatDate(item.publishedAt)}`}
        </p>
        {isOwner && left !== null && item.status === "published" && (
          <p className="mt-1 text-sm text-slate-500">Будет опубликовано ещё {pluralDays(left)}</p>
        )}
      </div>

      <section aria-labelledby="desc">
        <h2 id="desc" className="mb-1 font-semibold">Описание</h2>
        <p className="whitespace-pre-line break-words text-slate-800">{item.description}</p>
      </section>

      <section aria-labelledby="author" className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 id="author" className="font-semibold">{item.author.name}</h2>
        <div className="mt-3 space-y-2">
          {tg && (
            <Button className="w-full" onClick={() => openTelegram(tg)}>
              Написать в Telegram @{item.contactUsername}
            </Button>
          )}
          {item.contactPhone && (
            <a href={`tel:${item.contactPhone.replace(/[^\d+]/g, "")}`} className="flex min-h-12 items-center justify-center rounded-xl border border-slate-300 px-4 py-3 font-medium hover:bg-slate-100">
              Позвонить {item.contactPhone}
            </a>
          )}
          {!tg && !item.contactPhone && <p className="text-sm text-slate-500">Автор не указал контакты.</p>}
        </div>
      </section>

      {notice && <p role="status" className="text-sm text-slate-600">{notice}</p>}

      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={toggleFav} aria-pressed={Boolean(item.isFavorite)}>
          {item.isFavorite ? "♥ В избранном" : "♡ В избранное"}
        </Button>
        <Button variant="secondary" onClick={share}>Поделиться</Button>
        {isOwner ? (
          <Link to={`/edit/${item.id}`} className="inline-flex min-h-12 items-center rounded-xl border border-slate-300 bg-white px-4 py-3 font-medium hover:bg-slate-100">Редактировать</Link>
        ) : (
          item.status === "published" && (
            <Button variant="ghost" onClick={() => (user ? setReporting(true) : setNotice("Войдите через Telegram, чтобы пожаловаться"))}>
              Пожаловаться
            </Button>
          )
        )}
      </div>

      {reporting && <ReportForm listingId={item.id} onClose={(msg) => { setReporting(false); if (msg) setNotice(msg); }} />}
    </article>
  );
}

function ReportForm({ listingId, onClose }: { listingId: number; onClose: (msg?: string) => void }) {
  const [reason, setReason] = useState<string>(REPORT_REASONS[0]);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const send = async () => {
    setBusy(true);
    setErr("");
    try {
      await api.report(listingId, reason, comment.trim() || undefined);
      onClose("Спасибо! Жалоба отправлена администратору.");
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) onClose("Вы уже отправляли жалобу на это объявление.");
      else setErr(e instanceof ApiError ? e.message : "Не удалось отправить жалобу");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div role="dialog" aria-label="Жалоба" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
      <h2 className="font-semibold">Причина жалобы</h2>
      <select value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} aria-label="Причина">
        {REPORT_REASONS.map((r) => <option key={r} value={r}>{REPORT_REASON_LABELS[r]}</option>)}
      </select>
      <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} rows={3} placeholder="Комментарий (необязательно)" className={inputCls} />
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      <div className="flex gap-2">
        <Button onClick={send} disabled={busy}>Отправить</Button>
        <Button variant="secondary" onClick={() => onClose()}>Отмена</Button>
      </div>
    </div>
  );
}
