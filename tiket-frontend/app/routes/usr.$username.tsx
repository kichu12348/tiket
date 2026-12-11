import { createFileRoute, notFound } from "@tanstack/react-router";
import { fetchPublicProfile } from "../usr/[username]/api/profilePageServer";
import PublicProfilePage from "@/app/usr/[username]/page";
import { buildProfileHead } from "../usr/[username]/functions/buildProfileHead";

export const Route = createFileRoute("/usr/$username")({
  loader: async ({ params }) => {
    const data = await fetchPublicProfile({ data: params.username });
    if (!data) {
      throw notFound();
    }
    return data;
  },
  // Rendered on the server, so link previews see these tags.
  head: ({ loaderData }) =>
    loaderData ? buildProfileHead(loaderData.profile) : {},
  ssr: true,
  component: PublicProfilePage,
});
