export type InfoView =
  | "signin"
  | "loading"
  | "not-registered"
  | "host"
  | "error"
  | "ready";

interface InfoViewInput {
  isSignedIn: boolean;
  isHostOrTeam: boolean;
  isLoading: boolean;
  hasData: boolean;
  statusCode: number | undefined;
  error: string | null;
}

/** Which version of the page to show for the current load state. */
export function getInfoView({
  isSignedIn,
  isHostOrTeam,
  isLoading,
  hasData,
  statusCode,
  error,
}: InfoViewInput): InfoView {
  if (!isSignedIn || statusCode === 401) return "signin";
  if (isLoading) return "loading";
  if (hasData) return "ready";
  if (statusCode === 404) return isHostOrTeam ? "host" : "not-registered";
  if (error) return "error";
  return "loading";
}
