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
