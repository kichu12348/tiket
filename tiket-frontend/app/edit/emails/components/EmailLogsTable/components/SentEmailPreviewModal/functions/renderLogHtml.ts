import { renderCompiled } from "@tiket/email-compiler";
import DOMPurify from "isomorphic-dompurify";
import type { EmailLog } from "@/types/email";

/**
 * The HTML of a sent email: its body with the values it was sent with filled
 * in, then cleaned again. A log with no stored body shows its subject instead.
 */
export function renderLogHtml(log: EmailLog): string {
  const html = log.body ? renderCompiled(log.body, log.vars ?? {}) : log.subject;
  return DOMPurify.sanitize(html);
}
