import type { HeadMeta } from "../../functions/buildEventHead";

/** The info page is one person's registration, so it must never be indexed. */
export function buildInfoHead(eventTitle: string): { meta: HeadMeta[] } {
  return {
    meta: [
      { title: `Your registration · ${eventTitle} | Tiket` },
      { name: "robots", content: "noindex, nofollow" },
    ],
  };
}
