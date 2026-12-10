import type { FastifyReply, FastifyRequest } from "fastify";
import { getPublicProfile } from "../services/profile.service";
import { handleControllerError } from "../utils/errors";

export const getPublicUser = async (
  request: FastifyRequest<{ Params: { username: string } }>,
  reply: FastifyReply,
) => {
  try {
    const user = await getPublicProfile(request.params.username);
    if (!user) return reply.status(404).send({ error: "User not found" });
    return { user };
  } catch (error) {
    return handleControllerError(request, reply, error);
  }
};
