import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import fastifyStatic from "@fastify/static";
import { and, desc, eq, sql } from "drizzle-orm";
import { LIMITS, listingPath, parseListingIdFromSlug } from "@amatly/shared";
import { schema } from "./db/client.js";
import { getListing, searchPublic } from "./services/listings.js";
import { listCategories, listCities } from "./services/misc.js";
import { escapeHtml, jsonForScript, renderHead, renderListingBody } from "./lib/seo.js";

const SITE = "Amatly";

/**
 * Раздача собранного фронтенда + SEO для публичных страниц (п. 21 ТЗ):
 * HTML для объявлений формируется на сервере (title, description, Open Graph,
 * JSON-LD и видимый текст), после чего SPA берёт управление на клиенте.
 * Страницы работают без Telegram.
 */
export async function registerWeb(app: FastifyInstance): Promise<void> {
  const { config, db, storage } = app.ctx;
  const dist = config.WEB_DIST_DIR;
  if (!dist || !existsSync(path.join(dist, "index.html"))) {
    app.log.warn("WEB_DIST_DIR не задан или пуст — раздача фронтенда отключена");
    return;
  }
  const template = readFileSync(path.join(dist, "index.html"), "utf8");
  const origin = new URL(config.PUBLIC_URL).origin;

  await app.register(fastifyStatic, {
    root: path.resolve(dist),
    wildcard: false,
    index: false,
    setHeaders(res, filePath) {
      // файлы с хешем в имени можно кэшировать навсегда, HTML — нет
      if (filePath.includes(`${path.sep}assets${path.sep}`)) {
        res.header("Cache-Control", "public, max-age=31536000, immutable");
      }
    },
  });

  // Дефолтные <title> и <meta description> из шаблона убираем, если страница задаёт свои:
  // дубли этих тегов ухудшают индексацию.
  const stripDefaults = (t: string) =>
    t.replace(/<title>[\s\S]*?<\/title>\s*/i, "").replace(/<meta\s+name="description"[^>]*>\s*/i, "");

  function page(opts: { head: string; body?: string; state?: unknown; ssr?: boolean; status?: number }) {
    const base = opts.head.includes("<title>") ? stripDefaults(template) : template;
    let html = base
      .replace("<!--__AMATLY_HEAD__-->", opts.head)
      .replace("<!--__AMATLY_SSR__-->", opts.body ?? "")
      .replace(
        "<!--__AMATLY_STATE__-->",
        opts.state ? `<script>window.__AMATLY_STATE__=${jsonForScript(opts.state)}</script>` : "",
      );
    // Сервер отдаёт «облегчённую» разметку для роботов и первого рендера; клиент рендерит заново.
    if (opts.ssr) html = html.replace('<div id="root">', '<div id="root" data-seo="1">');
    return html;
  }

  const sendHtml = (reply: import("fastify").FastifyReply, html: string, status = 200, cache = "no-cache") =>
    reply.status(status).header("Content-Type", "text/html; charset=utf-8").header("Cache-Control", cache).send(html);

  // ---- robots.txt / sitemap.xml ----
  app.get("/robots.txt", async (_req, reply) => {
    reply.type("text/plain").header("Cache-Control", "public, max-age=3600");
    return ["User-agent: *", "Disallow: /api/", "Disallow: /admin", "Disallow: /my", "Disallow: /new", "Disallow: /edit/", "Disallow: /favorites", `Sitemap: ${origin}/sitemap.xml`, ""].join("\n");
  });

  app.get("/sitemap.xml", async (_req, reply) => {
    const rows = await db
      .select({ id: schema.listings.id, title: schema.listings.title, updatedAt: schema.listings.updatedAt })
      .from(schema.listings)
      .where(and(eq(schema.listings.status, "published"), sql`${schema.listings.expiresAt} > now()`))
      .orderBy(desc(schema.listings.publishedAt))
      .limit(50000);
    const urls = [
      `<url><loc>${origin}/</loc><changefreq>hourly</changefreq><priority>1.0</priority></url>`,
      ...rows.map(
        (r) =>
          `<url><loc>${escapeHtml(origin + listingPath(r.id, r.title))}</loc><lastmod>${r.updatedAt.toISOString()}</lastmod></url>`,
      ),
    ];
    reply.type("application/xml").header("Cache-Control", "public, max-age=900");
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
  });

  // ---- Главная ----
  app.get("/", async (_req, reply) => {
    const [categories, cities, latest] = await Promise.all([
      listCategories(db),
      listCities(db),
      searchPublic(db, storage, { sort: "new", page: 1 }),
    ]);
    const head = renderHead({
      title: `${SITE} — объявления для туркмен в России`,
      description: "Бесплатная доска объявлений для туркмен в России: работа, недвижимость, услуги, товары в Москве, Санкт-Петербурге, Казани и других городах.",
      url: `${origin}/`,
      image: undefined,
    });
    const body = `<h1>Amatly — объявления для туркмен в России</h1><ul>${latest.items
      .slice(0, 10)
      .map((l) => `<li><a href="${escapeHtml(listingPath(l.id, l.title))}">${escapeHtml(l.title)}</a></li>`)
      .join("")}</ul>`;
    return sendHtml(reply, page({ head, body, state: { categories, cities }, ssr: true }));
  });

  // ---- Публичная страница объявления ----
  app.get<{ Params: { slug: string } }>("/listing/:slug", async (req, reply) => {
    const id = parseListingIdFromSlug(req.params.slug);
    const notFoundPage = () =>
      sendHtml(reply, page({ head: renderHead({ title: `Объявление не найдено — ${SITE}`, description: "", url: origin, noindex: true }) }), 404);
    if (!id) return notFoundPage();

    let listing;
    try {
      // анонимно: приватные и неопубликованные объявления сюда не попадают
      listing = await getListing(db, storage, id, null);
    } catch {
      return notFoundPage();
    }

    // канонический адрес: если slug устарел (заголовок изменили) — 301
    const canonicalPath = listingPath(listing.id, listing.title);
    if (decodeURIComponent(req.url.split("?")[0]!) !== canonicalPath) {
      return reply.redirect(canonicalPath, 301);
    }

    const [categories, cities] = await Promise.all([listCategories(db), listCities(db)]);
    const head = renderHead({
      title: `${listing.title} — ${listing.city.name} | ${SITE}`,
      description: listing.description.replace(/\s+/g, " ").slice(0, 160),
      url: origin + canonicalPath,
      image: listing.images[0] ? absolute(origin, listing.images[0].url) : undefined,
      jsonLd: {
        "@context": "https://schema.org",
        "@type": "Product",
        name: listing.title,
        description: listing.description.slice(0, 500),
        image: listing.images.map((i) => absolute(origin, i.url)),
        ...(listing.price !== null
          ? { offers: { "@type": "Offer", price: listing.price, priceCurrency: listing.currency, availability: "https://schema.org/InStock" } }
          : {}),
      },
    });
    return sendHtml(reply, page({ head, body: renderListingBody(listing), state: { categories, cities }, ssr: true }), 200, "public, max-age=60");
  });

  // Для остальных известных маршрутов SPA отдаём оболочку; неизвестные пути — 404 со SPA-страницей
  const spaRoutes = ["/search", "/new", "/my", "/favorites", "/admin"];
  for (const r of spaRoutes) {
    app.get(r, async (_req, reply) => {
      const noindex = r !== "/search";
      return sendHtml(reply, page({ head: noindex ? renderHead({ title: SITE, description: "", url: origin + r, noindex: true }) : "" }));
    });
  }
  app.get("/edit/:id", async (_req, reply) => sendHtml(reply, page({ head: renderHead({ title: SITE, description: "", url: origin, noindex: true }) })));

  app.webNotFound = async (_req, reply) =>
    // статические файлы отдаёт fastify-static; всё остальное — SPA-оболочка с кодом 404
    sendHtml(reply, page({ head: renderHead({ title: `Страница не найдена — ${SITE}`, description: "", url: origin, noindex: true }) }), 404);

}

function absolute(origin: string, url: string): string {
  return /^https?:\/\//.test(url) ? url : origin + url;
}

export const _LIMITS = LIMITS;
