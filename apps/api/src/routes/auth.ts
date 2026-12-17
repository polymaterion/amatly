import type { FastifyPluginAsync } from "fastify";
import { telegramInitDataSchema, telegramLoginWidgetSchema, type MeDto } from "@amatly/shared";
import { SESSION_COOKIE, csrfGuard, requireUser } from "../app.js";
import { createSession, destroySession } from "../services/sessions.js";
import { upsertTelegramUser } from "../services/users.js";
import { verifyInitData, verifyLoginWidget, type TelegramUser } from "../lib/telegram.js";
import { forbidden, unauthorized } from "../lib/errors.js";

export const authRoutes: FastifyPluginAsync = async (app) => {
  const { db, config } = app.ctx;
  const guard = csrfGuard(config);
  const strict = { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } };

  async function startSession(reply: import("fastify").FastifyReply, tg: TelegramUser): Promise<MeDto> {
    const user = await upsertTelegramUser(db, tg, config.ADMIN_TELEGRAM_IDS);
    if (user.status !== "active") throw forbidden("Аккаунт заблокирован");
    const token = await createSession(db, user.id, config.SESSION_TTL_DAYS);
    reply.setCookie(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: config.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: config.SESSION_TTL_DAYS * 86_400,
    });
    return { id: user.id, name: user.name, username: user.username, role: user.role as MeDto["role"] };
  }

  // Вход из Telegram Mini App
  app.post("/auth/telegram", strict, async (req, reply) => {
    await guard(req, reply);
    const { initData } = telegramInitDataSchema.parse(req.body);
    const tg = verifyInitData(initData, config.TELEGRAM_BOT_TOKEN);
    if (!tg) throw unauthorized("Не удалось подтвердить данные Telegram");
    return startSession(reply, tg);
  });

  // Вход на сайте через Telegram Login Widget
  app.post("/auth/telegram-widget", strict, async (req, reply) => {
    await guard(req, reply);
    const data = telegramLoginWidgetSchema.parse(req.body);
    // Подпись считается по исходным полям, поэтому передаём их «как есть»
    const raw = req.body as Record<string, string | number | undefined>;
    const tg = verifyLoginWidget(raw, config.TELEGRAM_BOT_TOKEN);
    if (!tg || tg.id !== data.id) throw unauthorized("Не удалось подтвердить данные Telegram");
    return startSession(reply, tg);
  });

  app.post("/auth/logout", async (req, reply) => {
    await guard(req, reply);
    if (req.sessionToken) await destroySession(db, req.sessionToken);
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return { ok: true };
  });

  app.get("/me", async (req): Promise<MeDto> => {
    const u = requireUser(req);
    return { id: u.id, name: u.name, username: u.username, role: u.role as MeDto["role"] };
  });
};
