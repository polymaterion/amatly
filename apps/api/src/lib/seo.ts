import type { ListingDto } from "@amatly/shared";
import { formatPriceRu } from "./text.js";

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Безопасная вставка JSON в <script>: экранируем всё, что может закрыть тег или сломать разбор. */
export function jsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export interface HeadOpts {
  title: string;
  description: string;
  url: string;
  image?: string;
  noindex?: boolean;
  jsonLd?: unknown;
}

export function renderHead(o: HeadOpts): string {
  const t = escapeHtml(o.title);
  const d = escapeHtml(o.description);
  const parts = [
    `<title>${t}</title>`,
    o.description ? `<meta name="description" content="${d}" />` : "",
    `<link rel="canonical" href="${escapeHtml(o.url)}" />`,
    o.noindex ? `<meta name="robots" content="noindex, nofollow" />` : "",
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="Amatly" />`,
    `<meta property="og:locale" content="ru_RU" />`,
    `<meta property="og:title" content="${t}" />`,
    o.description ? `<meta property="og:description" content="${d}" />` : "",
    `<meta property="og:url" content="${escapeHtml(o.url)}" />`,
    o.image ? `<meta property="og:image" content="${escapeHtml(o.image)}" />` : "",
    `<meta name="twitter:card" content="${o.image ? "summary_large_image" : "summary"}" />`,
    o.jsonLd ? `<script type="application/ld+json">${jsonForScript(o.jsonLd)}</script>` : "",
  ];
  return parts.filter(Boolean).join("\n    ");
}

/** Видимый текст объявления для роботов и для первого кадра до загрузки JS. */
export function renderListingBody(l: ListingDto): string {
  const img = l.images[0]
    ? `<img src="${escapeHtml(l.images[0].url)}" alt="${escapeHtml(l.title)}" width="800" height="600" />`
    : "";
  return [
    `<article>`,
    img,
    `<h1>${escapeHtml(l.title)}</h1>`,
    `<p>${escapeHtml(formatPriceRu(l.price, l.currency))}</p>`,
    `<p>${escapeHtml(l.city.name)} · ${escapeHtml(l.category.name)}</p>`,
    `<p>${escapeHtml(l.description).replace(/\n/g, "<br>")}</p>`,
    `</article>`,
  ].join("");
}
