import { createHash } from "node:crypto";
import {
  compileEmailTemplate,
  compileHtmlBody,
  extractVariables,
  flattenInterpolationData,
  type CompiledEmail,
  type InterpolationData,
} from "@tiket/email-compiler";
import {
  emailBodies,
  emailTemplates,
  type EmailDocumentJSON,
} from "@db/schema";
import { eq } from "drizzle-orm";
import type { Database } from "../db/types";
import { sanitizeEmailHtml } from "../utils/html";

export interface StoredBody {
  id: string;
  content: CompiledEmail;
}

/** A template body is an editor document, or an HTML string written before the editor existed. */
export type TemplateBody = EmailDocumentJSON | string | null | undefined;

function isEditorDocument(body: TemplateBody): body is EmailDocumentJSON {
  return typeof body === "object" && body !== null && "doc" in body;
}

/** Compiles whatever a template holds. `fallbackHtml` is used when the body is empty. */
export function compileTemplateBody(
  body: TemplateBody,
  fallbackHtml: string,
): CompiledEmail {
  if (isEditorDocument(body)) return compileEmailTemplate(body);
  return compileHtmlBody(
    typeof body === "string" && body ? body : fallbackHtml,
  );
}

/**
 * Cleans a compiled body once and works out which variables survived. The
 * `{{token}}` placeholders pass the sanitizer, so a stored body only needs its
 * values escaped when it is filled in.
 */
export function finalizeCompiledBody(compiled: CompiledEmail): CompiledEmail {
  const html = sanitizeEmailHtml(compiled.html);
  return { html, variables: extractVariables(html) };
}

/** Stores a body, or finds the row that already holds the same HTML. */
export async function storeCompiledBody(
  executor: Database,
  compiled: CompiledEmail,
): Promise<StoredBody> {
  const content = finalizeCompiledBody(compiled);
  const hash = createHash("sha256").update(content.html).digest("hex");
  const [inserted] = await executor
    .insert(emailBodies)
    .values({ hash, content })
    .onConflictDoNothing({ target: emailBodies.hash })
    .returning({ id: emailBodies.id });
  if (inserted) return { id: inserted.id, content };
  const [existing] = await executor
    .select({ id: emailBodies.id })
    .from(emailBodies)
    .where(eq(emailBodies.hash, hash));
  if (!existing) throw new Error("The email body could not be stored.");
  return { id: existing.id, content };
}

/** Compiles an editor document, stores it and returns the body id. */
export async function storeTemplateBody(
  executor: Database,
  document: EmailDocumentJSON,
): Promise<string> {
  return (await storeCompiledBody(executor, compileEmailTemplate(document))).id;
}

interface TemplateBodyRow {
  id: string;
  body: TemplateBody;
  bodyId: string | null;
}

/**
 * The compiled body of a template. A template saved before bodies were stored
 * has no `bodyId`: it is compiled now and the id is saved on the template, so
 * this happens once.
 */
export async function ensureTemplateBody(
  executor: Database,
  template: TemplateBodyRow,
  fallbackHtml: string,
): Promise<StoredBody> {
  if (template.bodyId) {
    const content = await getBody(executor, template.bodyId);
    if (content) return { id: template.bodyId, content };
  }
  const stored = await storeCompiledBody(
    executor,
    compileTemplateBody(template.body, fallbackHtml),
  );
  await executor
    .update(emailTemplates)
    .set({ bodyId: stored.id })
    .where(eq(emailTemplates.id, template.id));
  return stored;
}

export async function getBody(
  executor: Database,
  bodyId: string,
): Promise<CompiledEmail | null> {
  const [row] = await executor
    .select({ content: emailBodies.content })
    .from(emailBodies)
    .where(eq(emailBodies.id, bodyId));
  return row?.content ?? null;
}

/**
 * The values a body needs, taken from interpolation data. Only names the body
 * lists in `variables` are kept, so a job or log stores no more than it uses.
 */
export function pickVariables(
  variables: readonly string[],
  data?: InterpolationData | Record<string, string>,
): Record<string, string> {
  const available = flattenInterpolationData(data);
  const vars: Record<string, string> = {};
  for (const name of variables) {
    const value = available[name] ?? available[`{{${name}}}`];
    if (value !== undefined) vars[name] = value;
  }
  return vars;
}
