import type { FastifyInstance } from "fastify";
import { getPublicUser } from "@controllers/users";
import { getPublicProfileSchema } from "@schemas/users";

export default async function usersRoutes(fastify: FastifyInstance) {
  fastify.get("/:username", getPublicProfileSchema, getPublicUser);
}
