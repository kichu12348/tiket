import { createFileRoute, redirect } from "@tanstack/react-router";
import { getToken } from "@/lib/getToken";
import SettingsPage from "@/app/settings/page";

export const Route = createFileRoute("/settings")({
  beforeLoad: async () => {
    const token = await getToken();
    if (!token) {
      throw redirect({ to: "/signin" });
    }
  },
  head: () => ({
    meta: [
      { title: "Settings | Tiket" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: SettingsPage,
});
