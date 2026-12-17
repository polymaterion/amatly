import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { dictionaryInputSchema, dictionaryPatchSchema, listingStatusSchema, rejectInputSchema } from "@amatly/shared";
import { csrfGuard, requireAdmin } from "../app.js";
import { badRequest } from "../lib/errors.js";
import {
  approveListing,
  deleteListing,
  listForAdmin,
  rejectListing,
} from "../services/listings.js";
import {
  createCategory,
  createCity,
  deleteCategory,
  deleteCity,
  listCategories,
  listCities,
  listReports,
  listUsers,
  patchCategory,
  patchCity,
  setReportStatus,
  setUserStatus,
} from "../services/misc.js";

const intId = (v: string) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n <= 0) throw badRequest("Некорректный идентификатор");
  return n;
};

export const adminRoutes: FastifyPluginAsync = async (app) => {
  const { db, storage, config } = app.ctx;
  const guard = csrfGuard(config);

  // Все маршруты /admin/* требуют роль admin
  app.addHook("preHandler", async (req, reply) => {
    if (!req.url.split("?")[0]!.includes("/admin/")) return;
    await guard(req, reply);
    requireAdmin(req);
  });

  app.get("/admin/listings", async (req) => {
    const q = z
      .object({ status: listingStatusSchema.optional(), page: z.coerce.number().int().min(1).default(1) })
      .parse(req.query);
    return listForAdmin(db, storage, q.status, q.page);
  });

  app.post<{ Params: { id: string } }>("/admin/listings/:id/approve", async (req) => {
    const admin = requireAdmin(req);
    await approveListing(db, admin.id, intId(req.params.id));
    return { ok: true };
  });

  app.post<{ Params: { id: string } }>("/admin/listings/:id/reject", async (req) => {
    const admin = requireAdmin(req);
    const { comment } = rejectInputSchema.parse(req.body);
    await rejectListing(db, admin.id, intId(req.params.id), comment);
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>("/admin/listings/:id", async (req, reply) => {
    const admin = requireAdmin(req);
    await deleteListing(db, storage, admin, intId(req.params.id));
    return reply.status(204).send();
  });

  // Жалобы
  app.get("/admin/reports", async (req) => {
    const q = z.object({ status: z.enum(["open", "resolved", "dismissed"]).optional() }).parse(req.query);
    return listReports(db, q.status);
  });
  app.post<{ Params: { id: string } }>("/admin/reports/:id/resolve", async (req) => {
    return setReportStatus(db, intId(req.params.id), "resolved");
  });
  app.post<{ Params: { id: string } }>("/admin/reports/:id/dismiss", async (req) => {
    return setReportStatus(db, intId(req.params.id), "dismissed");
  });

  // Пользователи
  app.get("/admin/users", async () => listUsers(db));
  app.post<{ Params: { id: string } }>("/admin/users/:id/block", async (req) => {
    const admin = requireAdmin(req);
    await setUserStatus(db, admin.id, intId(req.params.id), "blocked");
    return { ok: true };
  });
  app.post<{ Params: { id: string } }>("/admin/users/:id/unblock", async (req) => {
    const admin = requireAdmin(req);
    await setUserStatus(db, admin.id, intId(req.params.id), "active");
    return { ok: true };
  });

  // Справочники
  app.get("/admin/cities", async () => listCities(db, true));
  app.post("/admin/cities", async (req, reply) => {
    const body = dictionaryInputSchema.parse(req.body);
    return reply.status(201).send(await createCity(db, body));
  });
  app.patch<{ Params: { id: string } }>("/admin/cities/:id", async (req) => {
    return patchCity(db, intId(req.params.id), dictionaryPatchSchema.parse(req.body));
  });
  app.delete<{ Params: { id: string } }>("/admin/cities/:id", async (req, reply) => {
    await deleteCity(db, intId(req.params.id));
    return reply.status(204).send();
  });

  app.get("/admin/categories", async () => listCategories(db, true));
  app.post("/admin/categories", async (req, reply) => {
    const body = dictionaryInputSchema.parse(req.body);
    return reply.status(201).send(await createCategory(db, body));
  });
  app.patch<{ Params: { id: string } }>("/admin/categories/:id", async (req) => {
    return patchCategory(db, intId(req.params.id), dictionaryPatchSchema.parse(req.body));
  });
  app.delete<{ Params: { id: string } }>("/admin/categories/:id", async (req, reply) => {
    await deleteCategory(db, intId(req.params.id));
    return reply.status(204).send();
  });
};
