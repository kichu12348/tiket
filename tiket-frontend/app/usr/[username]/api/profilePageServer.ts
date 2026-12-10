import { createServerFn } from "@tanstack/react-start";
import type { PublicProfile } from "@/types/profile";
import { getPublicProfile } from "./profileApi";

export const fetchPublicProfile = createServerFn({ method: "GET" })
  .validator((username: string) => username)
  .handler(async ({ data: username }): Promise<PublicProfile | null> => {
    return getPublicProfile(username);
  });
