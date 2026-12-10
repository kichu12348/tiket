import { getRouteApi } from "@tanstack/react-router";
import { getImageUrl } from "@/constants/config";
import { useEventRegistration } from "@/hooks/useEventRegistration";
import Navbar from "@/components/Navbar";
import InfoHeader from "./components/InfoHeader";
import InfoSkeleton from "./components/InfoSkeleton";
import InfoState from "./components/InfoState";
import LocationCard from "./components/LocationCard";
import ReceiptSection from "./components/ReceiptSection";
import RegistrationHero from "./components/RegistrationHero";
import TicketList from "./components/TicketList";
import { formatSchedule } from "./functions/formatSchedule";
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

  const cover = event.coverImage ? getImageUrl(event.coverImage) : null;
  const schedule = formatSchedule(
    event.startDate,
    event.endDate,
    event.timezone,
  );
  const printHide = styles.printHide;

  return (
    <div className={styles.pageWrapper}>
      <div className={`${styles.background} ${printHide}`} />
      <div className={`${styles.nav} ${printHide}`}>
        <Navbar
          isAuthenticated={Boolean(user)}
          user={
            user
              ? { name: user.name, avatarUrl: user.avatarUrl, slug: user.slug }
              : null
          }
          borderBottom
        />
      </div>

      <div className={styles.page}>
        <div className={printHide}>
          <InfoHeader
            title={event.title}
            eventSlug={event.slug}
            coverUrl={cover}
            scheduleLabel={`${schedule.dateLabel} · ${schedule.timeLabel}`}
          />
        </div>

        {view === "loading" && (
          <div className={printHide}>
            <InfoSkeleton />
          </div>
        )}

        {(view === "signin" ||
          view === "not-registered" ||
          view === "host" ||
          view === "error") && (
          <div className={printHide}>
            <InfoState
              kind={view}
              eventSlug={event.slug}
              eventId={event.id}
              message={registration.error}
              onRetry={registration.refetch}
            />
          </div>
        )}

        {view === "ready" && data && (
          <>
            <div className={printHide}>
              <RegistrationHero
                event={event}
                status={data.status}
                tickets={data.tickets}
                location={data.location}
                hasPaidOrder={data.orders.some((order) => !order.isFree)}
              />
            </div>
            <div className={printHide}>
              <LocationCard location={data.location} />
            </div>
            <div className={printHide}>
              <TicketList tickets={data.tickets} timeZone={event.timezone} />
            </div>
            <ReceiptSection orders={data.orders} timeZone={event.timezone} />
          </>
        )}
      </div>
    </div>
  );
}
