import type React from "react";
import DOMPurify from "isomorphic-dompurify";
import { Link, getRouteApi } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { getImageUrl } from "@/constants/config";
import { generateBrandTheme } from "@/lib/color";
import { useEventRegistration } from "@/hooks/useEventRegistration";
import CoverGlow from "@/components/CoverGlow";
import eventStyles from "@/app/[eventSlug]/EventPage.module.css";
import HostedBy from "@/app/[eventSlug]/components/HostedBy";
import EventDetails from "./components/EventDetails";
import InfoSkeleton from "./components/InfoSkeleton";
import InfoState from "./components/InfoState";
import ReceiptSection from "./components/ReceiptSection";
import StatusBanner from "./components/StatusBanner";
import TicketList from "./components/TicketList";
import { getInfoView } from "./functions/getInfoView";
import styles from "./InfoPage.module.css";

const routeApi = getRouteApi("/$eventSlug/info");

export default function EventInfoPage() {
  const { event, user } = routeApi.useLoaderData();
  const registration = useEventRegistration(event.id, Boolean(user));
  const { data } = registration;

  const view = getInfoView({
    isSignedIn: Boolean(user),
    isHostOrTeam: Boolean(event.isAssociated),
    isLoading: registration.isLoading,
    hasData: data !== null,
    statusCode: registration.statusCode,
    error: registration.error,
  });

  const eventFont = event.theme?.fontFamily;
  const cover = event.coverImage ? getImageUrl(event.coverImage) : null;
  const printHide = styles.printHide;

  return (
    <div
      className={styles.pageWrapper}
      style={
        {
          ...generateBrandTheme(event.theme?.color),
          "--event-font": eventFont || "'Inter', sans-serif",
          fontFamily: eventFont || "inherit",
        } as React.CSSProperties
      }
    >
      <div className={eventStyles.page}>
        <div className={eventStyles.contentContainer}>
          <div className={`${eventStyles.leftColumn} ${printHide}`}>
            <div className={eventStyles.posterWrapper}>
              {cover && <CoverGlow src={cover} />}
              {cover ? (
                <img
                  src={cover}
                  alt={event.title}
                  className={eventStyles.posterImage}
                />
              ) : (
                <div
                  className={eventStyles.posterImage}
                  style={{ backgroundColor: "var(--brand-80-translucent)" }}
                />
              )}
            </div>
            <HostedBy eventId={event.id} />
          </div>

          <div className={eventStyles.rightColumn}>
            <div className={printHide}>
              <Link
                to="/$eventSlug"
                params={{ eventSlug: event.slug }}
                className={styles.back}
                data-testid="back-to-event"
              >
                <ChevronLeft size={18} aria-hidden="true" />
                Event page
              </Link>
            </div>

            <div className={`${styles.section} ${printHide}`}>
              {view === "loading" && <InfoSkeleton />}
              {view === "ready" && data && (
                <StatusBanner
                  status={data.status}
                  hasPaidOrder={data.orders.some((order) => !order.isFree)}
                />
              )}
              {(view === "signin" ||
                view === "not-registered" ||
                view === "host" ||
                view === "error") && (
                <InfoState
                  kind={view}
                  eventSlug={event.slug}
                  eventId={event.id}
                  message={registration.error}
                  onRetry={registration.refetch}
                />
              )}
            </div>

            <div className={`${eventStyles.headerSection} ${printHide}`}>
              <h1 className={eventStyles.title} style={{ fontFamily: eventFont }}>
                {event.title}
              </h1>
              <EventDetails event={event} location={data?.location ?? null} />
            </div>

            {view === "ready" && data && (
              <>
                <div className={`${styles.section} ${printHide}`}>
                  <TicketList tickets={data.tickets} timeZone={event.timezone} />
                </div>
                <div className={styles.section}>
                  <ReceiptSection orders={data.orders} timeZone={event.timezone} />
                </div>
              </>
            )}

            <div className={`${eventStyles.aboutSection} ${printHide}`}>
              <div className={eventStyles.sectionTitle}>About</div>
              <div
                className={`${eventStyles.aboutContent} prose prose-invert`}
                dangerouslySetInnerHTML={{
                  __html: DOMPurify.sanitize(
                    event.description || "No description provided.",
                  ),
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
