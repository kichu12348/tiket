import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { format } from "date-fns";
import { ExternalLink, Pencil, Share2 } from "lucide-react";
import { useEventStore } from "@/store/useEventStore";
import { useLiveEvent, useEventRevision } from "@/hooks/useLiveEvent";
import type { EventHost } from "@/api/events";
import { getEventHosts } from "@/api/events";
import { getEventInsights } from "@/api/attendees";
import type { EventInsightsData } from "@/types/attendee";
import { useCopyToClipboard } from "@/app/edit/overview/hooks/useCopyToClipboard";
import { useDownloadQr } from "@/app/edit/overview/hooks/useDownloadQr";
import { qrFileName } from "@/app/edit/overview/functions/qr";
import {
  getAttentionItems,
  getVenueLabel,
} from "@/app/edit/overview/functions/attention";
import NeedsAttention from "@/app/edit/overview/components/NeedsAttention";
import AtAGlance from "@/app/edit/overview/components/AtAGlance";
import ShareModal from "@/app/edit/overview/components/ShareModal";
import RecentRegistrations from "@/app/edit/overview/components/RecentRegistrations";
import HostsCard from "@/app/edit/overview/components/HostsCard";
import styles from "@/app/edit/overview/Overview.module.css";

export default function EditOverviewPage() {
  const { event } = useEventStore();
  const eventId = event?.id || "";

  useLiveEvent(eventId);
  const revision = useEventRevision(eventId);
  const { copied, copy } = useCopyToClipboard("Event link copied");
  const { qrRef, download: downloadQr } = useDownloadQr(
    qrFileName(event?.slug ?? ""),
  );

  const [hosts, setHosts] = useState<EventHost[]>([]);
  const [insights, setInsights] = useState<EventInsightsData | null>(null);
  const [isLoadingInsights, setIsLoadingInsights] = useState(true);
  const [isShareOpen, setIsShareOpen] = useState(false);

  useEffect(() => {
    if (!eventId) return;
    let isMounted = true;

    getEventHosts(eventId)
      .then((res) => {
        if (isMounted) setHosts(res || []);
      })
      .catch(console.error);

    getEventInsights(eventId)
      .then((data) => {
        if (isMounted) setInsights(data);
      })
      .catch(console.error)
      .finally(() => {
        if (isMounted) setIsLoadingInsights(false);
      });

    return () => {
      isMounted = false;
    };
  }, [eventId, revision]);

  if (!event) return null;

  const eventLink =
    typeof window !== "undefined"
      ? `${window.location.origin}/${event.slug}`
      : `/${event.slug}`;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerMain}>
          <div className={styles.statusBadge} data-status={event.status}>
            {event.status.charAt(0).toUpperCase() + event.status.slice(1)}
          </div>
          <h1 className={styles.title}>{event.title || "Untitled Event"}</h1>
          <p className={styles.meta}>
            <span>
              {format(new Date(event.startDate), "EEE, MMM d · h:mm a")} –{" "}
              {format(new Date(event.endDate), "h:mm a")}
            </span>
            <span className={styles.metaDot} aria-hidden="true" />
            <span className={styles.metaLocation}>{getVenueLabel(event)}</span>
            {event.requireApproval && (
              <>
                <span className={styles.metaDot} aria-hidden="true" />
                <span>Approval required</span>
              </>
            )}
          </p>
        </div>

        <div className={styles.actions}>
          <button
            type="button"
            className={styles.btnSecondary}
            aria-label="Share event"
            onClick={() => setIsShareOpen(true)}
          >
            <Share2 size={16} />
            <span className={styles.actionLabel}>Share</span>
          </button>

          <a
            href={eventLink}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.btnSecondary}
            aria-label="View public event page"
          >
            <ExternalLink size={16} />
            <span className={styles.actionLabel}>View Page</span>
          </a>

          <Link
            to="/edit/$eventId/details"
            params={{ eventId: event.id }}
            className={styles.btnPrimary}
            aria-label="Edit details"
          >
            <Pencil size={16} />
            <span className={styles.actionLabel}>Edit Details</span>
          </Link>
        </div>
      </header>

      <NeedsAttention
        eventId={event.id}
        items={getAttentionItems(event, insights)}
      />

      {insights ? (
        <AtAGlance
          summary={insights.summary}
          tierBreakdown={insights.tierBreakdown ?? []}
        />
      ) : (
        <p className={styles.loading}>
          {isLoadingInsights
            ? "Loading..."
            : "Insights are unavailable right now."}
        </p>
      )}

      <div className={styles.stack}>
        <RecentRegistrations
          eventId={event.id}
          items={insights?.recentActivity ?? []}
          isLoading={isLoadingInsights}
        />
        <HostsCard eventId={event.id} hosts={hosts} />
      </div>

      <ShareModal
        isOpen={isShareOpen}
        onClose={() => setIsShareOpen(false)}
        title={event.title}
        subtitle={`${format(new Date(event.startDate), "EEE, MMM d · h:mm a")} · ${getVenueLabel(event)}`}
        link={eventLink}
        coverImage={event.coverImage}
        copied={copied}
        onCopy={() => void copy(eventLink)}
        qrRef={qrRef}
        onDownloadQr={() => void downloadQr()}
      />
    </div>
  );
}
