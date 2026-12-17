import "fastify";
import type { Config } from "../config.js";
import type { Db } from "../db/client.js";
import type { Storage } from "../services/storage.js";
import type { schema } from "../db/client.js";

export type User = typeof schema.users.$inferSelect;

export type WebNotFound = (req: import("fastify").FastifyRequest, reply: import("fastify").FastifyReply) => Promise<unknown>;

export interface AppContext {
  config: Config;
  db: Db;
  storage: Storage;
}

declare module "fastify" {
  interface FastifyRequest {
    user: User | null;
    sessionToken: string | null;
  }
  interface FastifyInstance {
    ctx: AppContext;
    webNotFound: WebNotFound | null;
  }
}
