import type { FastifyPluginAsync } from "fastify";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import {
  markNotificationFailed,
  markNotificationSent,
  takePendingNotifications,
} from "../services/notify.js";
import { unauthorized } from "../lib/errors.js";

/** Внутренний API для бота: доступен только с BOT_INTERNAL_TOKEN. */
export const botRoutes: FastifyPluginAsync = async (app) => {
  const { db, config } = app.ctx;

  function checkToken(header: unknown) {
    const expected = config.BOT_INTERNAL_TOKEN;
    if (!expected || typeof header !== "string") throw unauthorized();
    const a = Buffer.from(header);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw unauthorized();
  }

  app.get("/internal/notifications", async (req) => {
    checkToken(req.headers["x-bot-token"]);
    return takePendingNotifications(db, 20);
  });

  app.post<{ Params: { id: string } }>("/internal/notifications/:id/result", async (req) => {
    checkToken(req.headers["x-bot-token"]);
    const id = Number(req.params.id);
    const body = z.object({ ok: z.boolean(), attempts: z.number().int().min(0).default(0) }).parse(req.body);
    if (body.ok) await markNotificationSent(db, id);
    else await markNotificationFailed(db, id, body.attempts);
    return { ok: true };
  });
};
