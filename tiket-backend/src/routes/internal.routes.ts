import type { FastifyInstance } from "fastify";
import { handleSweep } from "../controllers/internal.controller";
import { sweepSchema } from "../_schemas/internal.schema";

export default async function internalRoutes(fastify: FastifyInstance) {
  fastify.post("/sweep", sweepSchema, handleSweep);
}
