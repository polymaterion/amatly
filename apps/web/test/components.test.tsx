import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { ListingDto, MeDto } from "@amatly/shared";
import { AuthProvider } from "../src/state/auth";
import { DictionariesProvider } from "../src/state/dictionaries";
import { ListingCard } from "../src/components/ListingCard";
import { Pagination } from "../src/components/Pagination";
import { ListingPage } from "../src/pages/ListingPage";
import { ListingFormPage } from "../src/pages/ListingForm";
import { AdminPage } from "../src/pages/Admin";

const listing = (over: Partial<ListingDto> = {}): ListingDto => ({
  id: 7,
  slug: "7-sdam-komnatu",
  title: "Сдам комнату",
  description: "Уютная комната у метро",
  price: 25000,
  currency: "RUB",
  status: "published",
  category: { id: 2, name: "Недвижимость", slug: "nedvizhimost" },
  city: { id: 1, name: "Москва" },
  images: [],
  author: { id: 50, name: "Иван" },
  contactUsername: "ivan_tm",
  contactPhone: "+7 900 111-22-33",
  publishedAt: "2026-01-10T00:00:00Z",
  expiresAt: "2026-02-09T00:00:00Z",
  createdAt: "2026-01-09T00:00:00Z",
  ...over,
});

const dicts = {
  categories: [{ id: 2, name: "Недвижимость", slug: "n", isActive: true, sortOrder: 1 }],
  cities: [{ id: 1, name: "Москва", region: null, isActive: true, sortOrder: 1 }],
};

/** Подмена fetch: маршрутизирует по "METHOD /path". */
function mockApi(routes: Record<string, unknown | ((body?: unknown) => unknown)>) {
  const calls: { key: string; body?: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = String(url).replace("/api/v1", "").split("?")[0]!;
      const key = `${init?.method ?? "GET"} ${path}`;
      let body: unknown;
      if (typeof init?.body === "string") body = JSON.parse(init.body);
      calls.push({ key, body });
      const h = routes[key];
      if (h === undefined) return new Response(JSON.stringify({ error: "not_found", message: "Не найдено" }), { status: 404 });
      if (h instanceof Response) return h;
      const val = typeof h === "function" ? (h as (b?: unknown) => unknown)(body) : h;
      return val === null ? new Response(null, { status: 204 }) : new Response(JSON.stringify(val), { status: 200, headers: { "content-type": "application/json" } });
    }),
  );
  return calls;
}

const unauthorized = () => new Response(JSON.stringify({ error: "unauthorized", message: "Требуется авторизация" }), { status: 401 });
const me = (over: Partial<MeDto> = {}): MeDto => ({ id: 99, name: "Тест", username: "test", role: "user", ...over });

function renderAt(path: string, ui: { path: string; el: React.ReactNode }) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <DictionariesProvider initial={dicts}>
          <Routes>
            <Route path={ui.path} element={ui.el} />
          </Routes>
        </DictionariesProvider>
      </AuthProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  delete (window as { Telegram?: unknown }).Telegram;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ListingCard", () => {
  it("показывает цену, заголовок, город и ссылку на объявление", () => {
    render(<MemoryRouter><ListingCard item={listing()} /></MemoryRouter>);
    expect(screen.getByText(/25\s000 ₽/)).toBeInTheDocument();
    expect(screen.getByText("Сдам комнату")).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href", "/listing/7-sdam-komnatu");
    expect(screen.getByText("Нет фото")).toBeInTheDocument();
  });

  it("фото грузится лениво", () => {
    const l = listing({ images: [{ id: 1, key: "k", url: "/m/k.webp", thumbUrl: "/m/k_t.webp" }] });
    render(<MemoryRouter><ListingCard item={l} /></MemoryRouter>);
    expect(screen.getByRole("img")).toHaveAttribute("loading", "lazy");
  });

  it("кнопка избранного вызывает обработчик и отражает состояние", () => {
    const onToggle = vi.fn();
    render(<MemoryRouter><ListingCard item={listing({ isFavorite: true })} onToggleFavorite={onToggle} /></MemoryRouter>);
    const btn = screen.getByRole("button", { name: "Убрать из избранного" });
    expect(btn).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(btn);
    expect(onToggle).toHaveBeenCalledOnce();
  });
});

describe("Pagination", () => {
  it("скрыта для одной страницы", () => {
    const { container } = render(<Pagination page={1} total={20} pageSize={20} onChange={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });
  it("блокирует «Назад» на первой и «Далее» на последней", () => {
    const onChange = vi.fn();
    const { rerender } = render(<Pagination page={1} total={45} pageSize={20} onChange={onChange} />);
    expect(screen.getByText("Назад")).toBeDisabled();
    fireEvent.click(screen.getByText("Далее"));
    expect(onChange).toHaveBeenCalledWith(2);
    rerender(<Pagination page={3} total={45} pageSize={20} onChange={onChange} />);
    expect(screen.getByText("Далее")).toBeDisabled();
    expect(screen.getByText("3 из 3")).toBeInTheDocument();
  });
});

describe("страница объявления", () => {
  it("гость видит контакты автора и кнопку «Пожаловаться»", async () => {
    mockApi({ "GET /me": unauthorized(), "GET /listings/7-x": listing() });
    renderAt("/listing/7-x", { path: "/listing/:slug", el: <ListingPage /> });
    expect(await screen.findByText("Сдам комнату")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Написать в Telegram @ivan_tm/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Позвонить/ })).toHaveAttribute("href", "tel:+79001112233");
    expect(screen.getByRole("button", { name: "Пожаловаться" })).toBeInTheDocument();
  });

  it("гость при попытке пожаловаться получает приглашение войти, а не форму", async () => {
    mockApi({ "GET /me": unauthorized(), "GET /listings/7-x": listing() });
    renderAt("/listing/7-x", { path: "/listing/:slug", el: <ListingPage /> });
    fireEvent.click(await screen.findByRole("button", { name: "Пожаловаться" }));
    expect(await screen.findByText(/Войдите через Telegram, чтобы пожаловаться/)).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Жалоба" })).not.toBeInTheDocument();
  });

  it("владелец видит «Редактировать» вместо «Пожаловаться»", async () => {
    mockApi({ "GET /me": me({ id: 50 }), "GET /listings/7-x": listing() });
    renderAt("/listing/7-x", { path: "/listing/:slug", el: <ListingPage /> });
    expect(await screen.findByText("Редактировать")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Пожаловаться" })).not.toBeInTheDocument();
  });

  it("отправка жалобы вызывает API с выбранной причиной", async () => {
    const calls = mockApi({ "GET /me": me(), "GET /listings/7-x": listing(), "POST /reports": { id: 1 } });
    renderAt("/listing/7-x", { path: "/listing/:slug", el: <ListingPage /> });
    fireEvent.click(await screen.findByRole("button", { name: "Пожаловаться" }));
    fireEvent.change(screen.getByLabelText("Причина"), { target: { value: "fraud" } });
    fireEvent.click(screen.getByRole("button", { name: "Отправить" }));
    await waitFor(() => expect(calls.some((c) => c.key === "POST /reports")).toBe(true));
    expect(calls.find((c) => c.key === "POST /reports")?.body).toMatchObject({ listingId: 7, reason: "fraud" });
    expect(await screen.findByText(/Жалоба отправлена/)).toBeInTheDocument();
  });

  it("объявление не найдено → понятное сообщение (404)", async () => {
    mockApi({ "GET /me": unauthorized() });
    renderAt("/listing/999-x", { path: "/listing/:slug", el: <ListingPage /> });
    expect(await screen.findByText("Объявление не найдено")).toBeInTheDocument();
  });

  it("неопубликованное объявление помечено статусом и причиной отклонения", async () => {
    mockApi({ "GET /me": me({ id: 50 }), "GET /listings/7-x": listing({ status: "rejected", rejectReason: "Нет контактов" }) });
    renderAt("/listing/7-x", { path: "/listing/:slug", el: <ListingPage /> });
    expect(await screen.findByText("Отклонено")).toBeInTheDocument();
    expect(screen.getByText(/Причина отклонения: Нет контактов/)).toBeInTheDocument();
  });
});

describe("форма создания объявления", () => {
  it("гость видит приглашение войти вместо формы", async () => {
    mockApi({ "GET /me": unauthorized() });
    renderAt("/new", { path: "/new", el: <ListingFormPage /> });
    expect(await screen.findByText("Войдите через Telegram")).toBeInTheDocument();
    expect(screen.queryByLabelText("Заголовок")).not.toBeInTheDocument();
  });

  it("показывает ошибки обязательных полей и не отправляет пустую форму", async () => {
    const calls = mockApi({ "GET /me": me() });
    renderAt("/new", { path: "/new", el: <ListingFormPage /> });
    fireEvent.click(await screen.findByRole("button", { name: "Предпросмотр" }));
    expect(await screen.findByText(/Заголовок: от 3 до 100/)).toBeInTheDocument();
    expect(screen.getAllByText("Выберите категорию").length).toBeGreaterThan(1);
    expect(screen.getAllByText("Выберите город").length).toBeGreaterThan(1);
    expect(calls.some((c) => c.key === "POST /listings")).toBe(false);
  });

  it("ограничивает длину заголовка полем ввода", async () => {
    mockApi({ "GET /me": me() });
    renderAt("/new", { path: "/new", el: <ListingFormPage /> });
    expect(await screen.findByPlaceholderText(/Сдам комнату/)).toHaveAttribute("maxlength", "100");
  });

  it("полный сценарий: заполнение → предпросмотр → отправка на модерацию", async () => {
    const calls = mockApi({ "GET /me": me(), "POST /listings": listing({ status: "pending" }) });
    renderAt("/new", { path: "/new", el: <ListingFormPage /> });
    await screen.findByText("Новое объявление");
    fireEvent.change(screen.getByPlaceholderText(/Сдам комнату/), { target: { value: "Сдам комнату у метро" } });
    fireEvent.change(screen.getAllByRole("combobox")[0]!, { target: { value: "2" } });
    fireEvent.change(screen.getAllByRole("combobox")[1]!, { target: { value: "1" } });
    fireEvent.change(document.querySelector("textarea")!, { target: { value: "Уютная комната, все условия" } });
    fireEvent.change(screen.getByPlaceholderText("0 — бесплатно"), { target: { value: "25000" } });
    fireEvent.click(screen.getByRole("button", { name: "Предпросмотр" }));

    expect(await screen.findByText("Предпросмотр")).toBeInTheDocument();
    expect(screen.getByText("Сдам комнату у метро")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Отправить на модерацию" }));

    await waitFor(() => expect(calls.some((c) => c.key === "POST /listings")).toBe(true));
    expect(calls.find((c) => c.key === "POST /listings")?.body).toMatchObject({
      title: "Сдам комнату у метро", categoryId: 2, cityId: 1, price: 25000, imageKeys: [],
    });
  });

  it("серверная ошибка валидации показывается пользователю, форма остаётся", async () => {
    mockApi({
      "GET /me": me(),
      "POST /listings": new Response(JSON.stringify({ error: "bad_request", message: "Город недоступен" }), { status: 400 }),
    });
    renderAt("/new", { path: "/new", el: <ListingFormPage /> });
    await screen.findByText("Новое объявление");
    fireEvent.change(screen.getByPlaceholderText(/Сдам комнату/), { target: { value: "Сдам комнату" } });
    fireEvent.change(screen.getAllByRole("combobox")[0]!, { target: { value: "2" } });
    fireEvent.change(screen.getAllByRole("combobox")[1]!, { target: { value: "1" } });
    fireEvent.change(document.querySelector("textarea")!, { target: { value: "Описание объявления" } });
    fireEvent.click(screen.getByRole("button", { name: "Предпросмотр" }));
    fireEvent.click(await screen.findByRole("button", { name: "Отправить на модерацию" }));
    expect(await screen.findByText("Город недоступен")).toBeInTheDocument();
    expect(screen.getByText("Новое объявление")).toBeInTheDocument();
  });
});

describe("админ-панель", () => {
  it("обычному пользователю доступ закрыт", async () => {
    mockApi({ "GET /me": me({ role: "user" }) });
    renderAt("/admin", { path: "/admin", el: <AdminPage /> });
    expect(await screen.findByText("Доступ только для администраторов")).toBeInTheDocument();
    expect(screen.queryByText("Администрирование")).not.toBeInTheDocument();
  });

  it("администратор видит очередь модерации и может одобрить", async () => {
    const calls = mockApi({
      "GET /me": me({ role: "admin" }),
      "GET /admin/listings": { items: [listing({ status: "pending" })], page: 1, pageSize: 20, total: 1 },
      "POST /admin/listings/7/approve": { ok: true },
    });
    renderAt("/admin", { path: "/admin", el: <AdminPage /> });
    fireEvent.click(await screen.findByRole("button", { name: "Одобрить" }));
    await waitFor(() => expect(calls.some((c) => c.key === "POST /admin/listings/7/approve")).toBe(true));
  });

  it("отклонение невозможно без причины", async () => {
    const calls = mockApi({
      "GET /me": me({ role: "admin" }),
      "GET /admin/listings": { items: [listing({ status: "pending" })], page: 1, pageSize: 20, total: 1 },
      "POST /admin/listings/7/reject": { ok: true },
    });
    renderAt("/admin", { path: "/admin", el: <AdminPage /> });
    fireEvent.click(await screen.findByRole("button", { name: "Отклонить" }));
    const confirm = screen.getAllByRole("button", { name: "Отклонить" }).at(-1)!;
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByRole("dialog").querySelector("textarea")!, { target: { value: "Нет контактов" } });
    expect(confirm).not.toBeDisabled();
    fireEvent.click(confirm);
    await waitFor(() => expect(calls.find((c) => c.key === "POST /admin/listings/7/reject")?.body).toEqual({ comment: "Нет контактов" }));
  });
});
