import type { FastifyPluginAsync } from "fastify";
import { listingsQuerySchema, parseListingIdFromSlug } from "@amatly/shared";
import { getListing, searchPublic } from "../services/listings.js";
import { listCategories, listCities } from "../services/misc.js";
import { badRequest } from "../lib/errors.js";

export const publicRoutes: FastifyPluginAsync = async (app) => {
  const { db, storage } = app.ctx;

  app.get("/categories", async (_req, reply) => {
    reply.header("Cache-Control", "public, max-age=60");
    return listCategories(db);
  });

  app.get("/cities", async (_req, reply) => {
    reply.header("Cache-Control", "public, max-age=60");
    return listCities(db);
  });

  app.get("/listings", async (req, reply) => {
    const q = listingsQuerySchema.parse(req.query);
    const page = await searchPublic(db, storage, q, req.user?.id);
    // персональный признак isFavorite есть только у авторизованных — их ответ не кэшируем публично
    reply.header("Cache-Control", req.user ? "private, no-store" : "public, max-age=30");
    return page;
  });

  app.get<{ Params: { id: string } }>("/listings/:id", async (req, reply) => {
    const id = parseListingIdFromSlug(req.params.id);
    if (!id) throw badRequest("Некорректный идентификатор");
    reply.header("Cache-Control", "private, no-store");
    return getListing(db, storage, id, req.user);
  });
};
