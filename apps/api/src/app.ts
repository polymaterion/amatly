import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import cookie from "@fastify/cookie";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import multipart from "@fastify/multipart";
import { ZodError } from "zod";
import { LIMITS } from "@amatly/shared";
import type { Config } from "./config.js";
import type { Db } from "./db/client.js";
import type { Storage } from "./services/storage.js";
import { HttpError, forbidden, unauthorized } from "./lib/errors.js";
import { findSessionUser } from "./services/sessions.js";
import { authRoutes } from "./routes/auth.js";
import { listingRoutes } from "./routes/listings.js";
import { publicRoutes } from "./routes/public.js";
import { adminRoutes } from "./routes/admin.js";
import { uploadRoutes } from "./routes/uploads.js";
import { botRoutes } from "./routes/bot.js";
import type { WebNotFound } from "./lib/context.js";

export const SESSION_COOKIE = "amatly_sid";

export interface BuildOpts {
  config: Config;
  db: Db;
  storage: Storage;
  logger?: boolean;
  /** В тестах лимиты отключаются, если не проверяются явно */
  rateLimit?: boolean;
}

export async function buildApp(opts: BuildOpts): Promise<FastifyInstance> {
  const { config, db, storage } = opts;
  const app = Fastify({
    logger: opts.logger
      ? {
          level: "info",
          // в логах не должно быть токенов и cookie
          redact: ["req.headers.cookie", "req.headers.authorization", "req.headers['x-bot-token']"],
        }
      : false,
    trustProxy: true,
    bodyLimit: 1024 * 1024,
  });

  app.decorate("ctx", { config, db, storage });
  app.decorateRequest("user", null);
  app.decorateRequest("sessionToken", null);

  await app.register(helmet, {
    // CSP настраивается на уровне nginx/HTML-страниц; API отдаёт JSON
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: "same-site" },
  });
  await app.register(cookie);
  if (opts.rateLimit !== false) {
    await app.register(rateLimit, { global: true, max: 300, timeWindow: "1 minute" });
  }
  await app.register(multipart, {
    limits: { fileSize: LIMITS.MAX_IMAGE_BYTES, files: 1, fields: 5 },
  });

  // Определяем пользователя по cookie; заблокированные не проходят
  app.addHook("onRequest", async (req) => {
    const token = req.cookies[SESSION_COOKIE];
    if (!token) return;
    const user = await findSessionUser(db, token);
    if (user && user.status === "active") {
      req.user = user;
      req.sessionToken = token;
    }
  });

  app.setErrorHandler((err: unknown, req, reply) => {
    if (err instanceof HttpError) {
      return reply.status(err.statusCode).send({ error: err.code, message: err.message });
    }
    if (err instanceof ZodError) {
      return reply.status(400).send({
        error: "validation_error",
        message: "Проверьте введённые данные",
        issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      });
    }
    const e = err as { statusCode?: number; code?: string; message?: string };
    if (e.statusCode && e.statusCode >= 400 && e.statusCode < 500) {
      return reply.status(e.statusCode).send({ error: e.code ?? "bad_request", message: e.message });
    }
    req.log.error({ err }, "unhandled error");
    return reply.status(500).send({ error: "internal", message: "Внутренняя ошибка сервера" });
  });

  // Единый обработчик 404. Веб-слой (SEO/SPA) может подменить поведение для не-API путей.
  app.decorate("webNotFound", null as WebNotFound | null);
  app.setNotFoundHandler(async (req, reply) => {
    const web = app.webNotFound;
    if (web && !req.url.startsWith("/api/")) return web(req, reply);
    return reply.status(404).send({ error: "not_found", message: "Не найдено" });
  });

  app.get("/api/v1/health", async () => ({ status: "ok" }));

  await app.register(publicRoutes, { prefix: "/api/v1" });
  await app.register(authRoutes, { prefix: "/api/v1" });
  await app.register(listingRoutes, { prefix: "/api/v1" });
  await app.register(uploadRoutes, { prefix: "/api/v1" });
  await app.register(adminRoutes, { prefix: "/api/v1" });
  await app.register(botRoutes, { prefix: "/api/v1" });

  return app;
}

// ---- хелперы авторизации для маршрутов ----
export function requireUser(req: FastifyRequest) {
  if (!req.user) throw unauthorized();
  return req.user;
}
export function requireAdmin(req: FastifyRequest) {
  const u = requireUser(req);
  if (u.role !== "admin") throw forbidden();
  return u;
}
/** Защита от CSRF для cookie-сессий: изменяющие запросы должны идти с нашего origin. */
export function csrfGuard(config: Config) {
  const allowed = new URL(config.PUBLIC_URL).origin;
  return async (req: FastifyRequest, _reply: FastifyReply) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return;
    const origin = req.headers.origin;
    if (origin && origin !== allowed) throw forbidden("Недопустимый источник запроса");
    if (!origin && req.cookies[SESSION_COOKIE] && req.headers["sec-fetch-site"] === "cross-site") {
      throw forbidden("Недопустимый источник запроса");
    }
  };
}
