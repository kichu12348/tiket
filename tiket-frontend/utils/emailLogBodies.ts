import type { CompiledEmail, EmailLogItem } from "@/types/email";

/**
 * Points each log at its compiled body. The API sends every body once and the
 * logs refer to it by id, so logs that share a body share one object here too.
 */
export function attachLogBodies(
  logs: EmailLogItem[],
  bodies: Record<string, CompiledEmail> | undefined,
): EmailLogItem[] {
  if (!bodies) return logs;
  return logs.map((log) => {
    const body = log.bodyId ? bodies[log.bodyId] : undefined;
    return body ? { ...log, body } : log;
  });
}
