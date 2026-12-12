export type StyleObject = Record<string, string | number | null | undefined>;

export interface EmailDocumentMark {
  type: string;
  attrs?: Record<string, unknown>;
}

export interface EmailNodeJSON {
  type:
    | "doc"
    | "paragraph"
    | "heading"
    | "blockquote"
    | "bulletList"
    | "orderedList"
    | "listItem"
    | "containerBlock"
    | "buttonBlock"
    | "imageBlock"
    | "variable"
    | "text"
    | "hardBreak"
    | string;
  attrs?: {
    style?: StyleObject | string;
    level?: number;
    href?: string;
    src?: string;
    alt?: string;
    alignment?: "left" | "center" | "right" | "justify" | string;
    key?: string;
    label?: string;
    [key: string]: unknown;
  };
  marks?: EmailDocumentMark[];
  content?: EmailNodeJSON[];
  text?: string;
}

export interface EmailDocumentJSON {
  version: 1;
  canvasStyle?: StyleObject;
  doc: EmailNodeJSON;
}

/**
 * An email body compiled once, with `{{token}}` placeholders still in `html`.
 * `variables` lists the token names, so a sender knows which values to supply
 * without parsing `html`. A token written `{{name|url}}` sits at the start of
 * an `href` or `src`; its value must be an http, https or mailto URL.
 */
export interface CompiledEmail {
  html: string;
  variables: string[];
}
