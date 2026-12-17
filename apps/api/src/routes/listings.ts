import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  listingInputSchema,
  listingUpdateSchema,
  parseListingIdFromSlug,
  reportInputSchema,
} from "@amatly/shared";
import { csrfGuard, requireUser } from "../app.js";
import { badRequest } from "../lib/errors.js";
import {
  addFavorite,
  createListing,
  deleteListing,
  listFavorites,
  listMine,
  removeFavorite,
  resubmitListing,
  updateListing,
} from "../services/listings.js";
import { createReport, notifyAdminsAboutReport } from "../services/misc.js";
import { eq } from "drizzle-orm";
import { schema } from "../db/client.js";

const idParam = (v: string) => {
  const id = parseListingIdFromSlug(v);
  if (!id) throw badRequest("Некорректный идентификатор");
  return id;
};

export const listingRoutes: FastifyPluginAsync = async (app) => {
  const { db, storage, config } = app.ctx;
  const guard = csrfGuard(config);
  const writeLimit = { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } };

  app.post("/listings", writeLimit, async (req, reply) => {
    await guard(req, reply);
    const user = requireUser(req);
    const input = listingInputSchema.parse(req.body);
    const created = await createListing(db, storage, user.id, input);
    return reply.status(201).send(created);
  });

  app.patch<{ Params: { id: string } }>("/listings/:id", writeLimit, async (req, reply) => {
    await guard(req, reply);
    const user = requireUser(req);
    const patch = listingUpdateSchema.parse(req.body);
    return updateListing(db, storage, user, idParam(req.params.id), patch);
  });

  app.delete<{ Params: { id: string } }>("/listings/:id", async (req, reply) => {
    await guard(req, reply);
    const user = requireUser(req);
    await deleteListing(db, storage, user, idParam(req.params.id));
    return reply.status(204).send();
  });

  app.post<{ Params: { id: string } }>("/listings/:id/resubmit", writeLimit, async (req, reply) => {
    await guard(req, reply);
    const user = requireUser(req);
    await resubmitListing(db, user.id, idParam(req.params.id));
    return { ok: true };
  });

  app.get("/me/listings", async (req) => {
    const user = requireUser(req);
    return listMine(db, storage, user.id);
  });

  app.get("/me/favorites", async (req) => {
    const user = requireUser(req);
    return listFavorites(db, storage, user.id);
  });

  app.post<{ Params: { listingId: string } }>("/favorites/:listingId", async (req, reply) => {
    await guard(req, reply);
    const user = requireUser(req);
    await addFavorite(db, user.id, idParam(req.params.listingId));
    return reply.status(201).send({ ok: true });
  });

  app.delete<{ Params: { listingId: string } }>("/favorites/:listingId", async (req, reply) => {
    await guard(req, reply);
    const user = requireUser(req);
    await removeFavorite(db, user.id, idParam(req.params.listingId));
    return reply.status(204).send();
  });

  app.post("/reports", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (req, reply) => {
    await guard(req, reply);
    const user = requireUser(req);
    const input = reportInputSchema.parse(req.body);
    const report = await createReport(db, user.id, input);
    const [l] = await db.select().from(schema.listings).where(eq(schema.listings.id, input.listingId)).limit(1);
    await notifyAdminsAboutReport(db, config.ADMIN_TELEGRAM_IDS, input.listingId, l?.title ?? "");
    return reply.status(201).send({ id: report.id });
  });
};

export const _z = z;
