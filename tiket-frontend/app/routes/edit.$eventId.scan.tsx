import { createFileRoute } from "@tanstack/react-router";
import ScanPage from "@/app/scan/page";

export const Route = createFileRoute("/edit/$eventId/scan")({
  ssr: false,
  component: ScanPage,
});
