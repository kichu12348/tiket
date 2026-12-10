import { createFileRoute, notFound } from "@tanstack/react-router";
import { fetchEventPageData } from "../[eventSlug]/api/eventPageServer";
import EventPage from "@/app/[eventSlug]/page";
import { buildEventHead } from "../[eventSlug]/functions/buildEventHead";
import { ticketSelectionSearchSchema } from "../[eventSlug]/utils/ticketSelection";

export const Route = createFileRoute("/$eventSlug/")({
  validateSearch: (search) => ticketSelectionSearchSchema.parse(search),
  loader: async ({ params }) => {
    const data = await fetchEventPageData({ data: params.eventSlug });
    if (!data || !data.event) {
      throw notFound();
    }
    return data;
  },
  // Rendered on the server, so crawlers and link previews see these tags.
  head: ({ loaderData }) =>
    loaderData
      ? buildEventHead({
          event: loaderData.event,
          availability: loaderData.availability,
          origin: loaderData.origin,
        })
      : {},
  ssr: true,
  component: EventPage,
});
