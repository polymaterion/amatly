import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ADMIN_TG_ID, login, resetDb, setup, teardown, validListing, type TestEnv } from "./helpers.js";
import { seedDictionaries } from "../src/db/seed.js";
import { registerWeb } from "../src/web.js";
import { escapeHtml, jsonForScript } from "../src/lib/seo.js";
import { buildApp } from "../src/app.js";
import { LocalStorage } from "../src/services/storage.js";
import { loadConfig } from "../src/config.js";
import { createDb } from "../src/db/client.js";
import type { FastifyInstance } from "fastify";

const TEMPLATE = `<!doctype html><html lang="ru"><head><meta charset="UTF-8"><title>x</title><meta name="description" content="default">
<!--__AMATLY_HEAD__--></head><body><div id="root"><!--__AMATLY_SSR__--></div><!--__AMATLY_STATE__--></body></html>`;

let env: TestEnv;
let web: FastifyInstance;
let webHandle: ReturnType<typeof createDb>;

beforeAll(async () => {
  const dist = mkdtempSync(path.join(tmpdir(), "amatly-dist-"));
  writeFileSync(path.join(dist, "index.html"), TEMPLATE);
  writeFileSync(path.join(dist, "favicon.svg"), "<svg/>");
  env = await setup({ WEB_DIST_DIR: dist, PUBLIC_URL: "https://amatly.ru" });
  webHandle = createDb(env.config.DATABASE_URL);
  const cfg = loadConfig({ ...process.env, NODE_ENV: "test", DATABASE_URL: env.config.DATABASE_URL, SESSION_SECRET: "test-secret-test-secret-test-secret", TELEGRAM_BOT_TOKEN: "123456:TEST-TOKEN", PUBLIC_URL: "https://amatly.ru", WEB_DIST_DIR: dist, ADMIN_TELEGRAM_IDS: String(ADMIN_TG_ID) } as NodeJS.ProcessEnv);
  web = await buildApp({ config: cfg, db: webHandle.db, storage: new LocalStorage(dist, "/api/v1/media"), rateLimit: false });
  await registerWeb(web);
  await web.ready();
});
afterAll(async () => {
  await web.close();
  await webHandle.close();
  await teardown(env);
});
beforeEach(async () => {
  await resetDb(env.handle);
  await seedDictionaries(env.handle.db);
});

async function publish(over: Record<string, unknown> = {}) {
  const owner = await login(env, { id: 3001 });
  const admin = await login(env, { id: ADMIN_TG_ID });
  const c = (await env.app.inject({ method: "POST", url: "/api/v1/listings", headers: { cookie: owner.cookie }, payload: validListing(over) })).json();
  await env.app.inject({ method: "POST", url: `/api/v1/admin/listings/${c.id}/approve`, headers: { cookie: admin.cookie } });
  return { id: c.id as number, owner };
}

describe("SEO", () => {
  it("страница объявления содержит title, description, canonical, Open Graph и JSON-LD", async () => {
    const { id } = await publish({ title: "Сдам квартиру в Москве", description: "Уютная двухкомнатная квартира рядом с метро" });
    const res = await web.inject({ method: "GET", url: `/listing/${id}-sdam-kvartiru-v-moskve` });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("text/html");
    expect(res.body).toContain("<title>Сдам квартиру в Москве — Москва | Amatly</title>");
    expect(res.body).toContain('<meta name="description" content="Уютная двухкомнатная');
    expect(res.body).toContain(`<link rel="canonical" href="https://amatly.ru/listing/${id}-sdam-kvartiru-v-moskve" />`);
    expect(res.body).toContain('property="og:title"');
    expect(res.body).toContain("application/ld+json");
    expect(res.body).toContain("<h1>Сдам квартиру в Москве</h1>");
    expect(res.body).not.toContain("noindex");
  });

  it("старый slug редиректит 301 на канонический", async () => {
    const { id } = await publish({ title: "Продам велосипед" });
    const res = await web.inject({ method: "GET", url: `/listing/${id}-old-slug` });
    expect(res.statusCode).toBe(301);
    expect(res.headers.location).toBe(`/listing/${id}-prodam-velosiped`);
  });

  it("неопубликованное и несуществующее объявление → 404 и noindex, без утечки содержимого", async () => {
    const owner = await login(env, { id: 3002 });
    const c = (await env.app.inject({ method: "POST", url: "/api/v1/listings", headers: { cookie: owner.cookie }, payload: validListing({ title: "СЕКРЕТНЫЙ ЧЕРНОВИК" }) })).json();
    const pending = await web.inject({ method: "GET", url: `/listing/${c.id}-x`, headers: { cookie: owner.cookie } });
    expect(pending.statusCode).toBe(404);
    expect(pending.body).not.toContain("СЕКРЕТНЫЙ");
    expect(pending.body).toContain("noindex");
    expect((await web.inject({ method: "GET", url: "/listing/99999-x" })).statusCode).toBe(404);
    expect((await web.inject({ method: "GET", url: "/listing/abc" })).statusCode).toBe(404);
  });

  it("XSS: HTML и скрипты в заголовке/описании экранируются", async () => {
    const { id } = await publish({
      title: `<script>alert(1)</script>"><img src=x onerror=alert(2)>`,
      description: `</script><script>alert(3)</script> обычный текст описания`,
    });
    const res = await web.inject({ method: "GET", url: `/listing/${id}-x` });
    const url = res.headers.location as string | undefined;
    const final = res.statusCode === 301 ? await web.inject({ method: "GET", url: url! }) : res;
    expect(final.statusCode).toBe(200);
    expect(final.body).not.toContain("<script>alert");
    expect(final.body).not.toContain("<img src=x onerror");
    expect(final.body).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    // единственные <script> — наши собственные (JSON-LD и состояние)
    const scripts = final.body.match(/<script[^>]*>/g) ?? [];
    for (const s of scripts) expect(s).toMatch(/<script( type="application\/ld\+json")?>/);
  });

  it("в HTML ровно один <title> и один description (без дублей из шаблона)", async () => {
    const { id } = await publish({ title: "Мастер маникюра" });
    for (const url of ["/", `/listing/${id}-master-manikyura`]) {
      const body = (await web.inject({ method: "GET", url })).body;
      expect(body.match(/<title>/g)).toHaveLength(1);
      expect(body.match(/name="description"/g)).toHaveLength(1);
      expect(body).not.toContain('content="default"');
    }
  });

  it("robots.txt закрывает служебные разделы и указывает sitemap", async () => {
    const res = await web.inject({ method: "GET", url: "/robots.txt" });
    expect(res.body).toContain("Disallow: /api/");
    expect(res.body).toContain("Disallow: /admin");
    expect(res.body).toContain("Sitemap: https://amatly.ru/sitemap.xml");
  });

  it("sitemap.xml содержит только опубликованные объявления", async () => {
    const { id } = await publish({ title: "Мастер маникюра" });
    const owner = await login(env, { id: 3003 });
    await env.app.inject({ method: "POST", url: "/api/v1/listings", headers: { cookie: owner.cookie }, payload: validListing({ title: "Не опубликовано" }) });
    const res = await web.inject({ method: "GET", url: "/sitemap.xml" });
    expect(res.headers["content-type"]).toContain("xml");
    expect(res.body).toContain(`https://amatly.ru/listing/${id}-master-manikyura`);
    expect(res.body).not.toContain("ne-opublikovano");
  });

  it("служебные страницы закрыты от индексации", async () => {
    for (const p of ["/admin", "/my", "/new", "/favorites"]) {
      expect((await web.inject({ method: "GET", url: p })).body).toContain("noindex");
    }
  });

  it("главная отдаёт справочники и ссылки на объявления", async () => {
    await publish({ title: "Ищу работу" });
    const res = await web.inject({ method: "GET", url: "/" });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain("window.__AMATLY_STATE__=");
    expect(res.body).toContain("Ищу работу");
  });

  it("неизвестный путь → 404, /api/* остаётся JSON", async () => {
    expect((await web.inject({ method: "GET", url: "/no/such/page" })).statusCode).toBe(404);
    const api = await web.inject({ method: "GET", url: "/api/v1/nope" });
    expect(api.statusCode).toBe(404);
    expect(api.headers["content-type"]).toContain("application/json");
  });
});

describe("хелперы", () => {
  it("escapeHtml экранирует опасные символы", () => {
    expect(escapeHtml(`<a href="x">'&`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;");
  });
  it("jsonForScript не позволяет закрыть тег script", () => {
    const out = jsonForScript({ a: "</script><script>alert(1)</script>" });
    expect(out).not.toContain("</script>");
    expect(JSON.parse(out).a).toBe("</script><script>alert(1)</script>");
  });
});
