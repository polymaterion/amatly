import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import sharp from "sharp";
import {
  ADMIN_TG_ID,
  login,
  makeInitData,
  resetDb,
  schema,
  setup,
  teardown,
  validListing,
  type TestEnv,
} from "./helpers.js";
import { seedDictionaries } from "../src/db/seed.js";
import { archiveExpired } from "../src/services/listings.js";

let env: TestEnv;
beforeAll(async () => {
  env = await setup();
});
afterAll(async () => {
  await teardown(env);
});
beforeEach(async () => {
  await resetDb(env.handle);
  await seedDictionaries(env.handle.db);
});

const call = (
  method: "GET" | "POST" | "PATCH" | "DELETE",
  url: string,
  opts: { cookie?: string; body?: unknown; headers?: Record<string, string> } = {},
) =>
  env.app.inject({
    method,
    url: `/api/v1${url}`,
    headers: { ...(opts.cookie ? { cookie: opts.cookie } : {}), ...opts.headers },
    ...(opts.body !== undefined ? { payload: opts.body as object } : {}),
  });

async function publishedListing(ownerTg = 2001, over: Record<string, unknown> = {}) {
  const owner = await login(env, { id: ownerTg, first_name: "Owner" });
  const admin = await login(env, { id: ADMIN_TG_ID, first_name: "Admin" });
  const created = (await call("POST", "/listings", { cookie: owner.cookie, body: validListing(over) })).json();
  await call("POST", `/admin/listings/${created.id}/approve`, { cookie: admin.cookie });
  return { owner, admin, id: created.id as number };
}

async function pngBuffer() {
  return sharp({ create: { width: 800, height: 600, channels: 3, background: "#3366cc" } }).png().toBuffer();
}

function multipartBody(filename: string, contentType: string, data: Buffer) {
  const boundary = "----amatlytest";
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`,
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  return {
    payload: Buffer.concat([head, data, tail]),
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
  };
}

describe("авторизация", () => {
  it("создаёт пользователя при первом входе и обновляет имя при повторном", async () => {
    await login(env, { id: 555, first_name: "Old", username: "old_name" });
    await login(env, { id: 555, first_name: "New", username: "new_name" });
    const rows = await env.handle.db.select().from(schema.users);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.name).toBe("New");
    expect(rows[0]!.username).toBe("new_name");
  });

  it("отклоняет подделанный initData", async () => {
    const res = await call("POST", "/auth/telegram", {
      body: { initData: makeInitData({ id: 1 }, { tamper: true }) },
    });
    expect(res.statusCode).toBe(401);
  });

  it("роль admin выдаётся только по ADMIN_TELEGRAM_IDS", async () => {
    const admin = await login(env, { id: ADMIN_TG_ID });
    const user = await login(env, { id: 777 });
    expect(admin.me.role).toBe("admin");
    expect(user.me.role).toBe("user");
  });

  it("/me требует авторизации; logout уничтожает сессию", async () => {
    expect((await call("GET", "/me")).statusCode).toBe(401);
    const { cookie } = await login(env, { id: 10 });
    expect((await call("GET", "/me", { cookie })).statusCode).toBe(200);
    await call("POST", "/auth/logout", { cookie });
    expect((await call("GET", "/me", { cookie })).statusCode).toBe(401);
  });

  it("cookie сессии httpOnly, токен в БД хранится хешем", async () => {
    const res = await call("POST", "/auth/telegram", { body: { initData: makeInitData({ id: 11 }) } });
    const c = res.cookies.find((x) => x.name === "amatly_sid")!;
    expect(c.httpOnly).toBe(true);
    const sessions = await env.handle.db.select().from(schema.sessions);
    expect(sessions[0]!.id).not.toBe(c.value);
  });

  it("заблокированный пользователь не может войти и теряет сессию", async () => {
    const admin = await login(env, { id: ADMIN_TG_ID });
    const u = await login(env, { id: 900 });
    await call("POST", `/admin/users/${u.me.id}/block`, { cookie: admin.cookie });
    expect((await call("GET", "/me", { cookie: u.cookie })).statusCode).toBe(401);
    const again = await call("POST", "/auth/telegram", { body: { initData: makeInitData({ id: 900 }) } });
    expect(again.statusCode).toBe(403);
  });

  it("запрос с чужого origin отклоняется (CSRF)", async () => {
    const { cookie } = await login(env, { id: 12 });
    const res = await call("POST", "/listings", {
      cookie,
      body: validListing(),
      headers: { origin: "https://evil.example" },
    });
    expect(res.statusCode).toBe(403);
  });
});

describe("объявления: жизненный цикл", () => {
  it("гость не может создать объявление", async () => {
    expect((await call("POST", "/listings", { body: validListing() })).statusCode).toBe(401);
  });

  it("новое объявление получает статус «На модерации» и не видно в каталоге", async () => {
    const u = await login(env, { id: 20 });
    const res = await call("POST", "/listings", { cookie: u.cookie, body: validListing() });
    expect(res.statusCode).toBe(201);
    expect(res.json().status).toBe("pending");
    const list = (await call("GET", "/listings")).json();
    expect(list.total).toBe(0);
    // гость не видит объявление и по прямой ссылке
    expect((await call("GET", `/listings/${res.json().id}`)).statusCode).toBe(404);
    // автор видит
    expect((await call("GET", `/listings/${res.json().id}`, { cookie: u.cookie })).statusCode).toBe(200);
  });

  it("валидация: короткий заголовок, лишние фото, неактивный город", async () => {
    const u = await login(env, { id: 21 });
    expect((await call("POST", "/listings", { cookie: u.cookie, body: validListing({ title: "ab" }) })).statusCode).toBe(400);
    expect(
      (await call("POST", "/listings", { cookie: u.cookie, body: validListing({ imageKeys: ["a", "b", "c", "d", "e", "f"] }) })).statusCode,
    ).toBe(400);
    await env.handle.db.update(schema.cities).set({ isActive: false }).where(eq(schema.cities.id, 1));
    expect((await call("POST", "/listings", { cookie: u.cookie, body: validListing() })).statusCode).toBe(400);
  });

  it("одобрение публикует на 30 дней, объявление появляется в каталоге", async () => {
    const { id } = await publishedListing();
    const [row] = await env.handle.db.select().from(schema.listings).where(eq(schema.listings.id, id));
    expect(row!.status).toBe("published");
    const days = (row!.expiresAt!.getTime() - row!.publishedAt!.getTime()) / 86_400_000;
    expect(Math.round(days)).toBe(30);
    const list = (await call("GET", "/listings")).json();
    expect(list.total).toBe(1);
    expect(list.items[0].id).toBe(id);
    expect((await call("GET", `/listings/${id}`)).statusCode).toBe(200);
  });

  it("публичное объявление отдаёт контакты автору и гостю", async () => {
    const { id } = await publishedListing(2002, { contactUsername: "@ivan_tm", contactPhone: "+7 900 111-22-33" });
    const dto = (await call("GET", `/listings/${id}`)).json();
    expect(dto.contactUsername).toBe("ivan_tm");
    expect(dto.contactPhone).toBe("+7 900 111-22-33");
  });

  it("пользователь не может редактировать или удалять чужое объявление", async () => {
    const { id } = await publishedListing(2003);
    const other = await login(env, { id: 2004 });
    expect((await call("PATCH", `/listings/${id}`, { cookie: other.cookie, body: { title: "Взлом" } })).statusCode).toBe(403);
    expect((await call("DELETE", `/listings/${id}`, { cookie: other.cookie })).statusCode).toBe(403);
    const [row] = await env.handle.db.select().from(schema.listings).where(eq(schema.listings.id, id));
    expect(row!.title).toBe("Сдам комнату");
  });

  it("редактирование опубликованного возвращает его на модерацию и убирает из каталога", async () => {
    const { owner, id } = await publishedListing(2005);
    const res = await call("PATCH", `/listings/${id}`, { cookie: owner.cookie, body: { title: "Новый заголовок" } });
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe("pending");
    expect((await call("GET", "/listings")).json().total).toBe(0);
  });

  it("владелец удаляет своё объявление", async () => {
    const { owner, id } = await publishedListing(2006);
    expect((await call("DELETE", `/listings/${id}`, { cookie: owner.cookie })).statusCode).toBe(204);
    expect((await call("GET", `/listings/${id}`, { cookie: owner.cookie })).statusCode).toBe(404);
  });

  it("«Мои объявления» показывает только свои со статусами", async () => {
    const a = await login(env, { id: 30 });
    const b = await login(env, { id: 31 });
    await call("POST", "/listings", { cookie: a.cookie, body: validListing() });
    await call("POST", "/listings", { cookie: b.cookie, body: validListing({ title: "Чужое объявление" }) });
    const mine = (await call("GET", "/me/listings", { cookie: a.cookie })).json();
    expect(mine).toHaveLength(1);
    expect(mine[0].status).toBe("pending");
  });
});

describe("модерация", () => {
  it("обычный пользователь не имеет доступа к админ-эндпоинтам", async () => {
    const u = await login(env, { id: 40 });
    expect((await call("GET", "/admin/listings", { cookie: u.cookie })).statusCode).toBe(403);
    expect((await call("GET", "/admin/listings")).statusCode).toBe(401);
    expect((await call("POST", "/admin/listings/1/approve", { cookie: u.cookie })).statusCode).toBe(403);
    expect((await call("POST", "/admin/cities", { cookie: u.cookie, body: { name: "Уфа" } })).statusCode).toBe(403);
  });

  it("отклонение требует причину, автор видит её и получает уведомление", async () => {
    const owner = await login(env, { id: 41 });
    const admin = await login(env, { id: ADMIN_TG_ID });
    const c = (await call("POST", "/listings", { cookie: owner.cookie, body: validListing() })).json();
    expect((await call("POST", `/admin/listings/${c.id}/reject`, { cookie: admin.cookie, body: {} })).statusCode).toBe(400);
    const rej = await call("POST", `/admin/listings/${c.id}/reject`, { cookie: admin.cookie, body: { comment: "Нет контактов" } });
    expect(rej.statusCode).toBe(200);
    const mine = (await call("GET", "/me/listings", { cookie: owner.cookie })).json();
    expect(mine[0].status).toBe("rejected");
    expect(mine[0].rejectReason).toBe("Нет контактов");
    const n = await env.handle.db.select().from(schema.notifications);
    expect(n.some((x) => x.telegramId === 41 && x.text.includes("Нет контактов"))).toBe(true);
    const logs = await env.handle.db.select().from(schema.moderationLogs);
    expect(logs[0]!.action).toBe("reject");
  });

  it("нельзя одобрить дважды (повторная обработка → 409)", async () => {
    const { admin, id } = await publishedListing(42);
    expect((await call("POST", `/admin/listings/${id}/approve`, { cookie: admin.cookie })).statusCode).toBe(409);
  });

  it("отклонённое можно отправить повторно на модерацию", async () => {
    const owner = await login(env, { id: 43 });
    const admin = await login(env, { id: ADMIN_TG_ID });
    const c = (await call("POST", "/listings", { cookie: owner.cookie, body: validListing() })).json();
    await call("POST", `/admin/listings/${c.id}/reject`, { cookie: admin.cookie, body: { comment: "Плохо" } });
    expect((await call("POST", `/listings/${c.id}/resubmit`, { cookie: owner.cookie })).statusCode).toBe(200);
    const [row] = await env.handle.db.select().from(schema.listings).where(eq(schema.listings.id, c.id));
    expect(row!.status).toBe("pending");
    expect(row!.rejectReason).toBeNull();
  });

  it("админ удаляет объявление; блокировка скрывает объявления пользователя", async () => {
    const { admin, owner, id } = await publishedListing(44);
    await call("POST", `/admin/users/${owner.me.id}/block`, { cookie: admin.cookie });
    expect((await call("GET", "/listings")).json().total).toBe(0);
    await call("POST", `/admin/users/${owner.me.id}/unblock`, { cookie: admin.cookie });
    expect((await call("DELETE", `/admin/listings/${id}`, { cookie: admin.cookie })).statusCode).toBe(204);
  });

  it("админа нельзя заблокировать", async () => {
    const admin = await login(env, { id: ADMIN_TG_ID });
    const other = await login(env, { id: 5000 });
    await env.handle.db.update(schema.users).set({ role: "admin" }).where(eq(schema.users.id, other.me.id));
    expect((await call("POST", `/admin/users/${other.me.id}/block`, { cookie: admin.cookie })).statusCode).toBe(400);
  });
});

describe("срок публикации 30 дней", () => {
  it("истёкшие объявления архивируются и скрываются; автор получает уведомление", async () => {
    const { id, owner } = await publishedListing(50);
    await env.handle.db
      .update(schema.listings)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(schema.listings.id, id));

    // ещё до запуска cron истёкшее не должно показываться
    expect((await call("GET", "/listings")).json().total).toBe(0);

    expect(await archiveExpired(env.handle.db)).toBe(1);
    const [row] = await env.handle.db.select().from(schema.listings).where(eq(schema.listings.id, id));
    expect(row!.status).toBe("archived");
    expect((await call("GET", `/listings/${id}`)).statusCode).toBe(404);
    const n = await env.handle.db.select().from(schema.notifications);
    expect(n.some((x) => x.telegramId === 50 && x.text.includes("истёк"))).toBe(true);

    // повторная публикация запускает новый 30-дневный срок
    expect((await call("POST", `/listings/${id}/resubmit`, { cookie: owner.cookie })).statusCode).toBe(200);
    const admin = await login(env, { id: ADMIN_TG_ID });
    await call("POST", `/admin/listings/${id}/approve`, { cookie: admin.cookie });
    const [again] = await env.handle.db.select().from(schema.listings).where(eq(schema.listings.id, id));
    expect(again!.status).toBe("published");
    expect(again!.expiresAt!.getTime()).toBeGreaterThan(Date.now() + 29 * 86_400_000);
  });

  it("активные объявления не архивируются", async () => {
    await publishedListing(51);
    expect(await archiveExpired(env.handle.db)).toBe(0);
  });
});

describe("поиск и фильтры", () => {
  async function seedThree() {
    const admin = await login(env, { id: ADMIN_TG_ID });
    const u = await login(env, { id: 60 });
    const mk = async (over: Record<string, unknown>) => {
      const c = (await call("POST", "/listings", { cookie: u.cookie, body: validListing(over) })).json();
      await call("POST", `/admin/listings/${c.id}/approve`, { cookie: admin.cookie });
      return c.id as number;
    };
    await mk({ title: "Сдам квартиру в Москве", description: "Двухкомнатная квартира у метро", cityId: 1, categoryId: 2 });
    await mk({ title: "Ищу работу водителем", description: "Есть опыт вождения, права категории B", cityId: 3, categoryId: 1 });
    await mk({ title: "Мастер маникюра", description: "Принимаю на дому, выезжаю по городу", cityId: 1, categoryId: 7 });
  }

  it("фильтр по городу и категории", async () => {
    await seedThree();
    expect((await call("GET", "/listings?cityId=1")).json().total).toBe(2);
    expect((await call("GET", "/listings?cityId=3")).json().total).toBe(1);
    expect((await call("GET", "/listings?categoryId=7")).json().total).toBe(1);
    expect((await call("GET", "/listings?cityId=1&categoryId=1")).json().total).toBe(0);
  });

  it("поиск по-русски учитывает морфологию (квартира → квартиру)", async () => {
    await seedThree();
    const r = (await call("GET", `/listings?q=${encodeURIComponent("квартиры")}`)).json();
    expect(r.total).toBe(1);
    expect(r.items[0].title).toContain("квартиру");
    const r2 = (await call("GET", `/listings?q=${encodeURIComponent("водитель")}`)).json();
    expect(r2.total).toBe(1);
  });

  it("поиск устойчив к спецсимволам и SQL-инъекциям", async () => {
    await seedThree();
    for (const q of ["'; DROP TABLE listings; --", "квартира & | ! ( )", "\\", "%_"]) {
      const r = await call("GET", `/listings?q=${encodeURIComponent(q)}`);
      expect(r.statusCode).toBe(200);
    }
    expect((await call("GET", "/listings")).json().total).toBe(3);
  });

  it("сортировка по дате и пагинация по 20", async () => {
    const admin = await login(env, { id: ADMIN_TG_ID });
    const u = await login(env, { id: 61 });
    for (let i = 1; i <= 25; i++) {
      const c = (await call("POST", "/listings", { cookie: u.cookie, body: validListing({ title: `Объявление номер ${i}` }) })).json();
      await call("POST", `/admin/listings/${c.id}/approve`, { cookie: admin.cookie });
    }
    const p1 = (await call("GET", "/listings?page=1")).json();
    const p2 = (await call("GET", "/listings?page=2")).json();
    expect(p1.items).toHaveLength(20);
    expect(p2.items).toHaveLength(5);
    expect(p1.total).toBe(25);
    expect(p1.items[0].title).toBe("Объявление номер 25");
    const old = (await call("GET", "/listings?sort=old")).json();
    expect(old.items[0].title).toBe("Объявление номер 1");
  });
});

describe("избранное и жалобы", () => {
  it("добавление, дубликаты, список и удаление", async () => {
    const { id } = await publishedListing(70);
    const u = await login(env, { id: 71 });
    expect((await call("POST", `/favorites/${id}`, { cookie: u.cookie })).statusCode).toBe(201);
    expect((await call("POST", `/favorites/${id}`, { cookie: u.cookie })).statusCode).toBe(201);
    const rows = await env.handle.db.select().from(schema.favorites);
    expect(rows).toHaveLength(1);
    expect((await call("GET", "/me/favorites", { cookie: u.cookie })).json()).toHaveLength(1);
    expect((await call("GET", `/listings/${id}`, { cookie: u.cookie })).json().isFavorite).toBe(true);
    await call("DELETE", `/favorites/${id}`, { cookie: u.cookie });
    expect((await call("GET", "/me/favorites", { cookie: u.cookie })).json()).toHaveLength(0);
    expect((await call("POST", `/favorites/${id}`)).statusCode).toBe(401);
  });

  it("жалоба: одна на объявление, нельзя на своё, админ получает уведомление", async () => {
    const { owner, id } = await publishedListing(72);
    const u = await login(env, { id: 73 });
    expect((await call("POST", "/reports", { cookie: u.cookie, body: { listingId: id, reason: "spam" } })).statusCode).toBe(201);
    expect((await call("POST", "/reports", { cookie: u.cookie, body: { listingId: id, reason: "fraud" } })).statusCode).toBe(409);
    expect((await call("POST", "/reports", { cookie: owner.cookie, body: { listingId: id, reason: "spam" } })).statusCode).toBe(400);
    expect((await call("POST", "/reports", { cookie: u.cookie, body: { listingId: id, reason: "bogus" } })).statusCode).toBe(400);
    const n = await env.handle.db.select().from(schema.notifications);
    expect(n.some((x) => x.telegramId === ADMIN_TG_ID && x.text.includes("жалоба"))).toBe(true);
    const admin = await login(env, { id: ADMIN_TG_ID });
    expect((await call("GET", "/admin/reports", { cookie: admin.cookie })).json()).toHaveLength(1);
  });
});

describe("города и категории", () => {
  it("админ добавляет и отключает город без изменения кода", async () => {
    const admin = await login(env, { id: ADMIN_TG_ID });
    const created = await call("POST", "/admin/cities", { cookie: admin.cookie, body: { name: "Екатеринбург" } });
    expect(created.statusCode).toBe(201);
    const cities = (await call("GET", "/cities")).json();
    expect(cities.map((c: { name: string }) => c.name)).toContain("Екатеринбург");
    await call("PATCH", `/admin/cities/${created.json().id}`, { cookie: admin.cookie, body: { isActive: false } });
    expect((await call("GET", "/cities")).json().map((c: { name: string }) => c.name)).not.toContain("Екатеринбург");
  });

  it("город, используемый в объявлениях, удалять нельзя; при отключении объявления остаются", async () => {
    const { admin, id } = await publishedListing(80);
    expect((await call("DELETE", "/admin/cities/1", { cookie: admin.cookie })).statusCode).toBe(409);
    await call("PATCH", "/admin/cities/1", { cookie: admin.cookie, body: { isActive: false } });
    expect((await call("GET", `/listings/${id}`)).statusCode).toBe(200);
    const unused = await call("POST", "/admin/cities", { cookie: admin.cookie, body: { name: "Уфа" } });
    expect((await call("DELETE", `/admin/cities/${unused.json().id}`, { cookie: admin.cookie })).statusCode).toBe(204);
  });

  it("дубликат города → 409", async () => {
    const admin = await login(env, { id: ADMIN_TG_ID });
    expect((await call("POST", "/admin/cities", { cookie: admin.cookie, body: { name: "Москва" } })).statusCode).toBe(409);
  });
});

describe("фотографии", () => {
  const upload = async (cookie: string, filename: string, type: string, data: Buffer) => {
    const m = multipartBody(filename, type, data);
    return env.app.inject({ method: "POST", url: "/api/v1/uploads/images", headers: { cookie, ...m.headers }, payload: m.payload });
  };

  it("загрузка PNG: сжатие в WebP, превью, привязка к объявлению", async () => {
    const u = await login(env, { id: 90 });
    const res = await upload(u.cookie, "a.png", "image/png", await pngBuffer());
    expect(res.statusCode).toBe(201);
    const { key, url, thumbUrl } = res.json();
    expect(key).toMatch(/\.webp$/);
    const created = await call("POST", "/listings", { cookie: u.cookie, body: validListing({ imageKeys: [key] }) });
    expect(created.statusCode).toBe(201);
    expect(created.json().images).toHaveLength(1);
    const media = await env.app.inject({ method: "GET", url: thumbUrl.replace("/api/v1", "/api/v1") });
    expect(media.statusCode).toBe(200);
    expect(media.headers["content-type"]).toContain("image/webp");
    expect(url).not.toBe(thumbUrl);
  });

  it("отвергает не-изображение, даже если заявлен image/png (проверка по содержимому)", async () => {
    const u = await login(env, { id: 91 });
    const res = await upload(u.cookie, "evil.png", "image/png", Buffer.from("<?php echo 1; ?> not an image at all"));
    expect(res.statusCode).toBe(400);
  });

  it("отвергает слишком большой файл", async () => {
    const u = await login(env, { id: 92 });
    const big = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(6 * 1024 * 1024)]);
    const res = await upload(u.cookie, "big.jpg", "image/jpeg", big);
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
  });

  it("гость не может загружать файлы", async () => {
    const m = multipartBody("a.png", "image/png", await pngBuffer());
    const res = await env.app.inject({ method: "POST", url: "/api/v1/uploads/images", headers: m.headers, payload: m.payload });
    expect(res.statusCode).toBe(401);
  });

  it("нельзя привязать чужое фото к своему объявлению", async () => {
    const a = await login(env, { id: 93 });
    const b = await login(env, { id: 94 });
    const { key } = (await upload(a.cookie, "a.png", "image/png", await pngBuffer())).json();
    const res = await call("POST", "/listings", { cookie: b.cookie, body: validListing({ imageKeys: [key] }) });
    expect(res.statusCode).toBe(403);
  });

  it("обход каталога через ../ в media невозможен", async () => {
    const res = await env.app.inject({ method: "GET", url: "/api/v1/media/..%2F..%2Fetc%2Fpasswd" });
    expect(res.statusCode).toBe(404);
  });
});

describe("внутренний API бота", () => {
  it("требует токен и отдаёт очередь уведомлений", async () => {
    expect((await call("GET", "/internal/notifications")).statusCode).toBe(401);
    expect((await call("GET", "/internal/notifications", { headers: { "x-bot-token": "wrong" } })).statusCode).toBe(401);
    await publishedListing(95);
    const ok = await call("GET", "/internal/notifications", { headers: { "x-bot-token": "bot-secret" } });
    expect(ok.statusCode).toBe(200);
    const list = ok.json();
    expect(list.length).toBeGreaterThan(0);
    await call("POST", `/internal/notifications/${list[0].id}/result`, {
      headers: { "x-bot-token": "bot-secret" },
      body: { ok: true },
    });
    const after = (await call("GET", "/internal/notifications", { headers: { "x-bot-token": "bot-secret" } })).json();
    expect(after.find((x: { id: number }) => x.id === list[0].id)).toBeUndefined();
  });
});

describe("целостность БД", () => {
  it("уникальность telegram_id и ограничения статусов на уровне БД", async () => {
    await env.handle.db.insert(schema.users).values({ telegramId: 1, name: "a" });
    await expect(env.handle.db.insert(schema.users).values({ telegramId: 1, name: "b" })).rejects.toThrow();
    await expect(
      env.handle.db.execute(sql`INSERT INTO users (telegram_id, name, role) VALUES (2, 'x', 'root')`),
    ).rejects.toThrow();
  });
});
