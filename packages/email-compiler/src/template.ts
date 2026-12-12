import { compileEmailJsonToTemplateHtml } from "./compiler";
import type { CompiledEmail, EmailDocumentJSON } from "./types";

const TOKEN_PATTERN = /\{\{\s*([^}]+?)\s*\}\}/g;
const URL_SUFFIX = "|url";
const SAFE_URL_PATTERN = /^(?:https?:|mailto:)/i;
const QR_TOKEN_PATTERN = /\{\{\s*ticket\.qrCodeUrl\s*\}\}/gi;
const URL_ATTRIBUTE_TOKEN_PATTERN =
  /(\b(?:href|src)\s*=\s*["']\s*)\{\{\s*([^}|]+?)\s*\}\}/gi;
const QR_IMAGE_TAG =
  '<img src="{{ticket.qrCodeUrl|url}}" alt="Ticket QR Code" width="160" height="160" style="display:block;margin:12px auto;border-radius:8px;" />';

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

interface ParsedToken {
  name: string;
  isUrl: boolean;
}

function parseToken(inner: string): ParsedToken {
  if (inner.endsWith(URL_SUFFIX)) {
    return { name: inner.slice(0, -URL_SUFFIX.length).trimEnd(), isUrl: true };
  }
  return { name: inner, isUrl: false };
}

/** Unique token names found in `text`, sorted. The `|url` marker is not part of a name. */
export function extractVariables(text: string): string[] {
  const names = new Set<string>();
  for (const match of text.matchAll(TOKEN_PATTERN)) {
    const inner = match[1];
    if (inner) names.add(parseToken(inner).name);
  }
  return [...names].sort();
}

/** Compiles an editor document once, leaving `{{tokens}}` for the sender to fill in. */
export function compileEmailTemplate(document: EmailDocumentJSON): CompiledEmail {
  const html = compileEmailJsonToTemplateHtml(document);
  return { html, variables: extractVariables(html) };
}

/**
 * Prepares an HTML string (a legacy template body or a system email) for
 * `renderCompiled`: a token that starts an `href` or `src` is marked as a URL,
 * and a bare `{{ticket.qrCodeUrl}}` becomes the QR image.
 */
export function compileHtmlBody(html: string): CompiledEmail {
  const compiled = html
    .replace(URL_ATTRIBUTE_TOKEN_PATTERN, "$1{{$2|url}}")
    .replace(QR_TOKEN_PATTERN, QR_IMAGE_TAG);
  return { html: compiled, variables: extractVariables(compiled) };
}

function hasOwn(vars: Record<string, string>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(vars, key);
}

/**
 * Fills a compiled body. Every value is HTML-escaped, and a `|url` token only
 * accepts an http, https or mailto value (anything else becomes `#`). A token
 * with no value renders empty. Replaced text is not scanned again, so a value
 * containing `{{...}}` stays as written.
 */
export function renderCompiled(
  compiled: CompiledEmail,
  vars: Record<string, string>,
): string {
  return compiled.html.replace(TOKEN_PATTERN, (_match, inner: string) => {
    const { name, isUrl } = parseToken(inner);
    const value = hasOwn(vars, name) ? (vars[name] ?? "") : "";
    if (isUrl) {
      const trimmed = value.trim();
      return escapeHtml(SAFE_URL_PATTERN.test(trimmed) ? trimmed : "#");
    }
    return escapeHtml(value);
  });
}
