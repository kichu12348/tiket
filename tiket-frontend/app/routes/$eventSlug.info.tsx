import { createFileRoute, notFound } from "@tanstack/react-router";
import { fetchEventInfoData } from "../[eventSlug]/api/eventPageServer";
import EventInfoPage from "@/app/[eventSlug]/info/page";
import { buildInfoHead } from "../[eventSlug]/info/functions/buildInfoHead";

export const Route = createFileRoute("/$eventSlug/info")({
  loader: async ({ params }) => {
    const data = await fetchEventInfoData({ data: params.eventSlug });
    if (!data || !data.event) {
      throw notFound();
    }
    return data;
  },
  head: ({ loaderData }) =>
    loaderData ? buildInfoHead(loaderData.event.title) : {},
  ssr: true,
  component: EventInfoPage,
});
