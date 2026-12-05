import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import HostInvitePage from "@/app/invites/host/page";

const hostInviteSearchSchema = z.object({
  token: z.string().catch(""),
});

export const Route = createFileRoute("/invites/host")({
  ssr: false,
  validateSearch: hostInviteSearchSchema,
  component: HostInvitePage,
});
