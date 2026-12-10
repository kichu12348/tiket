import { createFileRoute, notFound } from "@tanstack/react-router";
import { fetchPublicProfile } from "../usr/[username]/api/profilePageServer";
import PublicProfilePage from "@/app/usr/[username]/page";
import { buildProfileHead } from "../usr/[username]/functions/buildProfileHead";

export const Route = createFileRoute("/usr/$username")({
  loader: async ({ params }) => {
    const profile = await fetchPublicProfile({ data: params.username });
    if (!profile) {
      throw notFound();
    }
    return profile;
  },
  // Rendered on the server, so link previews see these tags.
  head: ({ loaderData }) => (loaderData ? buildProfileHead(loaderData) : {}),
  ssr: true,
  component: PublicProfilePage,
});
