import type { FastifyRequest, FastifyReply } from "fastify";
import {
  presignUpload,
  buildStorageKey,
  buildFullCdnUrl,
  AVATAR_CONTENT_TYPES,
  MAX_AVATAR_BYTES,
  type StorageObjectType,
} from "../services/storage.service";
import { isAuthenticationError } from "../utils/errors";

const MIME_MAP: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  svg: "image/svg+xml",
  ico: "image/x-icon",
  avif: "image/avif",
  "image/jpeg": "image/jpeg",
  "image/jpg": "image/jpeg",
  "image/png": "image/png",
  "image/webp": "image/webp",
  "image/svg+xml": "image/svg+xml",
  "image/x-icon": "image/x-icon",
  "image/avif": "image/avif",
};

export async function getSignedUrl(
  request: FastifyRequest<{
    Body: {
      filename: string;
      contentType: string;
      eventId?: string;
      objType?: StorageObjectType;
      size?: number;
    };
  }>,
  reply: FastifyReply,
) {
  try {
    await request.jwtVerify();
    const {
      filename,
      contentType,
      eventId,
      objType = "banner",
      size,
    } = request.body;

    const normalizedMime =
      MIME_MAP[contentType.toLowerCase()] ||
      (contentType.startsWith("image/") ? contentType : null);

    if (!normalizedMime) {
      return reply.status(400).send({ error: "Invalid content type" });
    }

    const isAvatar = objType === "avatar";
    if (isAvatar) {
      if (!AVATAR_CONTENT_TYPES.has(normalizedMime)) {
        return reply
          .status(400)
          .send({ error: "Avatar must be a JPEG, PNG or WebP image." });
      }
      if (size === undefined || size < 1 || size > MAX_AVATAR_BYTES) {
        return reply
          .status(400)
          .send({ error: "Avatar must be 1 MB or smaller." });
      }
    }

    // Avatars are always keyed under the caller's own id, never a client-sent one.
    const uniqueKey = buildStorageKey({
      eventId: isAvatar ? (request.user as { id: string }).id : eventId,
      objType,
      filename,
    });

    // 5-minute presigned PUT URL directly to S3 / Cloudflare R2
    const presignedUrl = await presignUpload(
      uniqueKey,
      normalizedMime,
      isAvatar ? size : undefined,
    );
    const fullCdnUrl = buildFullCdnUrl(uniqueKey);

    return reply.status(200).send({
      url: presignedUrl,
      max_size: isAvatar ? 1 : 10,
      filename: fullCdnUrl,
      fileUrl: fullCdnUrl,
      key: uniqueKey,
    });
  } catch (err) {
    if (isAuthenticationError(err)) {
      return reply.status(401).send({ error: "Unauthorized bound access." });
    }
    request.log.error(err);
    return reply.status(500).send({ error: "Internal Server Error" });
  }
}
