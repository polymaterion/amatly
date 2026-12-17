import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ALLOWED_IMAGE_MIME, LIMITS, listingInputSchema, type ListingDto } from "@amatly/shared";
import { api, ApiError, type UploadedImage } from "../lib/api";
import { formatPrice } from "../lib/format";
import { useDictionaries } from "../state/dictionaries";
import { RequireAuth } from "../components/RequireAuth";
import { Button, ErrorState, Field, Spinner, inputCls } from "../components/ui";

interface FormState {
  title: string;
  description: string;
  categoryId: string;
  cityId: string;
  price: string;
  contactUsername: string;
  contactPhone: string;
}
const EMPTY: FormState = { title: "", description: "", categoryId: "", cityId: "", price: "", contactUsername: "", contactPhone: "" };

export function ListingFormPage() {
  return (
    <RequireAuth reason="Чтобы разместить объявление, войдите через Telegram.">
      <ListingForm />
    </RequireAuth>
  );
}

function ListingForm() {
  const { id } = useParams();
  const editId = id ? Number(id) : null;
  const nav = useNavigate();
  const { categories, cities } = useDictionaries();
  const [form, setForm] = useState<FormState>(EMPTY);
  const [images, setImages] = useState<UploadedImage[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [uploading, setUploading] = useState(0);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [loading, setLoading] = useState(Boolean(editId));
  const [loadError, setLoadError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editId) return;
    api
      .listing(editId)
      .then((l: ListingDto) => {
        setForm({
          title: l.title,
          description: l.description,
          categoryId: String(l.category.id),
          cityId: String(l.city.id),
          price: l.price === null ? "" : String(l.price),
          contactUsername: l.contactUsername ?? "",
          contactPhone: l.contactPhone ?? "",
        });
        setImages(l.images.map((i) => ({ key: i.key, url: i.url, thumbUrl: i.thumbUrl })));
      })
      .catch((e: unknown) => setLoadError(e instanceof ApiError ? e.message : "Не удалось загрузить объявление"))
      .finally(() => setLoading(false));
  }, [editId]);

  const set = (k: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const onFiles = async (files: FileList | null) => {
    if (!files) return;
    const room = LIMITS.MAX_IMAGES - images.length;
    const list = Array.from(files).slice(0, Math.max(0, room));
    if (files.length > room) setFormError(`Можно загрузить не более ${LIMITS.MAX_IMAGES} фото`);
    else setFormError("");
    for (const f of list) {
      if (!(ALLOWED_IMAGE_MIME as readonly string[]).includes(f.type)) {
        setFormError("Допустимы только JPEG, PNG и WebP");
        continue;
      }
      if (f.size > LIMITS.MAX_IMAGE_BYTES) {
        setFormError("Файл слишком большой (макс. 5 МБ)");
        continue;
      }
      setUploading((n) => n + 1);
      try {
        const up = await api.uploadImage(f);
        setImages((prev) => (prev.length < LIMITS.MAX_IMAGES ? [...prev, up] : prev));
      } catch (e) {
        setFormError(e instanceof ApiError ? e.message : "Не удалось загрузить фото");
      } finally {
        setUploading((n) => n - 1);
      }
    }
    if (fileRef.current) fileRef.current.value = "";
  };

  const move = (i: number, d: -1 | 1) =>
    setImages((prev) => {
      const j = i + d;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });

  const buildPayload = () => ({
    title: form.title,
    description: form.description,
    categoryId: Number(form.categoryId) || 0,
    cityId: Number(form.cityId) || 0,
    price: form.price.trim() === "" ? null : Number(form.price.replace(/\s/g, "")),
    contactUsername: form.contactUsername,
    contactPhone: form.contactPhone,
    imageKeys: images.map((i) => i.key),
  });

  const validate = () => {
    const r = listingInputSchema.safeParse(buildPayload());
    if (r.success) {
      setErrors({});
      return true;
    }
    const e: Record<string, string> = {};
    for (const issue of r.error.issues) {
      const k = String(issue.path[0] ?? "form");
      if (e[k]) continue;
      e[k] =
        k === "title" ? `Заголовок: от ${LIMITS.TITLE_MIN} до ${LIMITS.TITLE_MAX} символов`
        : k === "description" ? `Описание: от ${LIMITS.DESCRIPTION_MIN} до ${LIMITS.DESCRIPTION_MAX} символов`
        : k === "categoryId" ? "Выберите категорию"
        : k === "cityId" ? "Выберите город"
        : k === "price" ? "Цена должна быть целым числом от 0"
        : k === "contactUsername" ? "Некорректный Telegram username"
        : k === "contactPhone" ? "Некорректный номер телефона"
        : issue.message;
    }
    setErrors(e);
    return false;
  };

  const submit = async () => {
    setFormError("");
    if (!validate()) return setPreview(false);
    setBusy(true);
    try {
      const payload = buildPayload();
      const saved = editId ? await api.updateListing(editId, payload) : await api.createListing(payload);
      nav("/my", { state: { justSaved: saved.id } });
    } catch (e) {
      setPreview(false);
      if (e instanceof ApiError && e.issues?.length) {
        const m: Record<string, string> = {};
        for (const i of e.issues) m[i.path.split(".")[0] ?? "form"] = i.message;
        setErrors(m);
      }
      setFormError(e instanceof ApiError ? e.message : "Не удалось сохранить объявление");
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Spinner />;
  if (loadError) return <ErrorState message={loadError} />;

  if (preview) {
    const cat = categories.find((c) => String(c.id) === form.categoryId)?.name;
    const city = cities.find((c) => String(c.id) === form.cityId)?.name;
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-semibold">Предпросмотр</h1>
        <article className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          {images[0] && <img src={images[0].url} alt="" className="aspect-[4/3] w-full rounded-xl object-cover" />}
          <p className="text-2xl font-bold">{formatPrice(form.price.trim() === "" ? null : Number(form.price))}</p>
          <h2 className="text-lg font-semibold">{form.title}</h2>
          <p className="text-sm text-slate-500">{city} · {cat}</p>
          <p className="whitespace-pre-line break-words">{form.description}</p>
          {form.contactUsername && <p className="text-sm">Telegram: @{form.contactUsername.replace(/^@/, "")}</p>}
          {form.contactPhone && <p className="text-sm">Телефон: {form.contactPhone}</p>}
        </article>
        <p className="text-sm text-slate-500">После отправки объявление будет проверено модератором.</p>
        {formError && <p role="alert" className="text-sm text-red-600">{formError}</p>}
        <div className="flex gap-2">
          <Button onClick={submit} disabled={busy} className="flex-1">{busy ? "Отправка…" : "Отправить на модерацию"}</Button>
          <Button variant="secondary" onClick={() => setPreview(false)}>Изменить</Button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (validate()) setPreview(true);
      }}
    >
      <h1 className="text-xl font-semibold">{editId ? "Редактирование" : "Новое объявление"}</h1>
      {editId && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">После сохранения объявление снова пройдёт модерацию.</p>}

      <Field label="Заголовок" error={errors.title}>
        <input value={form.title} onChange={set("title")} maxLength={LIMITS.TITLE_MAX} className={inputCls} placeholder="Например: Сдам комнату у метро" />
      </Field>
      <Field label="Категория" error={errors.categoryId}>
        <select value={form.categoryId} onChange={set("categoryId")} className={inputCls}>
          <option value="">Выберите категорию</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </Field>
      <Field label="Город" error={errors.cityId}>
        <select value={form.cityId} onChange={set("cityId")} className={inputCls}>
          <option value="">Выберите город</option>
          {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </Field>
      <Field label="Описание" error={errors.description} hint={`${form.description.length} / ${LIMITS.DESCRIPTION_MAX}`}>
        <textarea value={form.description} onChange={set("description")} maxLength={LIMITS.DESCRIPTION_MAX} rows={6} className={inputCls} />
      </Field>
      <Field label="Цена, ₽ (необязательно)" error={errors.price}>
        <input value={form.price} onChange={set("price")} inputMode="numeric" className={inputCls} placeholder="0 — бесплатно" />
      </Field>

      <div>
        <p className="mb-1 text-sm font-medium text-slate-700">Фотографии ({images.length}/{LIMITS.MAX_IMAGES})</p>
        <ul className="mb-2 grid grid-cols-3 gap-2">
          {images.map((im, i) => (
            <li key={im.key} className="relative overflow-hidden rounded-xl border border-slate-200">
              <img src={im.thumbUrl} alt={`Фото ${i + 1}`} className="aspect-square w-full object-cover" />
              <div className="absolute inset-x-0 bottom-0 flex justify-between bg-black/50 p-1 text-white">
                <button type="button" aria-label="Сдвинуть влево" onClick={() => move(i, -1)} className="h-9 w-9">‹</button>
                <button type="button" aria-label="Удалить фото" onClick={() => setImages((p) => p.filter((_, x) => x !== i))} className="h-9 w-9">✕</button>
                <button type="button" aria-label="Сдвинуть вправо" onClick={() => move(i, 1)} className="h-9 w-9">›</button>
              </div>
            </li>
          ))}
          {uploading > 0 && <li className="flex aspect-square items-center justify-center rounded-xl bg-slate-100 text-xs text-slate-500">Загрузка…</li>}
        </ul>
        {images.length < LIMITS.MAX_IMAGES && (
          <>
            <input ref={fileRef} type="file" accept={ALLOWED_IMAGE_MIME.join(",")} multiple onChange={(e) => void onFiles(e.target.files)} className="hidden" id="photos" />
            <label htmlFor="photos" className="flex min-h-12 cursor-pointer items-center justify-center rounded-xl border border-dashed border-slate-400 bg-white px-4 py-3 text-slate-700 hover:bg-slate-100">
              + Добавить фото
            </label>
          </>
        )}
        <p className="mt-1 text-xs text-slate-500">JPEG, PNG или WebP, до 5 МБ каждое.</p>
      </div>

      <Field label="Telegram username (необязательно)" error={errors.contactUsername} hint="Без @, например ivan_tm">
        <input value={form.contactUsername} onChange={set("contactUsername")} className={inputCls} autoCapitalize="none" />
      </Field>
      <Field label="Телефон (необязательно)" error={errors.contactPhone}>
        <input value={form.contactPhone} onChange={set("contactPhone")} inputMode="tel" className={inputCls} placeholder="+7 900 000-00-00" />
      </Field>

      {formError && <p role="alert" className="text-sm text-red-600">{formError}</p>}
      <Button type="submit" className="w-full" disabled={uploading > 0}>Предпросмотр</Button>
    </form>
  );
}
