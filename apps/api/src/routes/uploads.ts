import type { FastifyPluginAsync } from "fastify";
import { eq, and, isNull, sql } from "drizzle-orm";
import { LIMITS } from "@amatly/shared";
import { csrfGuard, requireUser } from "../app.js";
import { badRequest } from "../lib/errors.js";
import { processImage } from "../services/images.js";
import { schema } from "../db/client.js";

export const uploadRoutes: FastifyPluginAsync = async (app) => {
  const { db, storage, config } = app.ctx;
  const guard = csrfGuard(config);

  // Загрузка одного фото; возвращает ключ, который затем указывается в imageKeys объявления
  app.post(
    "/uploads/images",
    { config: { rateLimit: { max: 40, timeWindow: "1 minute" } } },
    async (req, reply) => {
      await guard(req, reply);
      const user = requireUser(req);

      // защита от накопления «сирот»: не более 20 неиспользованных загрузок на пользователя
      const [pending] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(schema.listingImages)
        .where(and(eq(schema.listingImages.uploaderId, user.id), isNull(schema.listingImages.listingId)));
      if ((pending?.n ?? 0) >= LIMITS.MAX_IMAGES * 4) throw badRequest("Слишком много неиспользованных загрузок");

      const file = await req.file();
      if (!file) throw badRequest("Файл не передан");
      const buf = await file.toBuffer();
      if (file.file.truncated) throw badRequest("Файл слишком большой (макс. 5 МБ)");

      const img = await processImage(buf);
      await storage.put(img.key, img.full, "image/webp");
      await storage.put(img.thumbKey, img.thumb, "image/webp");
      await db.insert(schema.listingImages).values({
        uploaderId: user.id,
        storageKey: img.key,
        thumbKey: img.thumbKey,
      });
      return reply.status(201).send({
        key: img.key,
        url: storage.publicUrl(img.key),
        thumbUrl: storage.publicUrl(img.thumbKey),
      });
    },
  );

  // Раздача файлов локального хранилища (в production с S3 этот маршрут не используется)
  if (config.STORAGE_DRIVER === "local") {
    app.get<{ Params: { "*": string } }>("/media/*", async (req, reply) => {
      const key = req.params["*"];
      let file: Awaited<ReturnType<typeof storage.get>> = null;
      try {
        file = await storage.get(key);
      } catch {
        file = null;
      }
      if (!file) return reply.status(404).send({ error: "not_found", message: "Не найдено" });
      reply.header("Cache-Control", "public, max-age=31536000, immutable");
      reply.header("X-Content-Type-Options", "nosniff");
      return reply.type(file.contentType).send(file.body);
    });
  }
};
