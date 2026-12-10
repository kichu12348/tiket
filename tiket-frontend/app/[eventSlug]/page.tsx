import type React from "react";
import DOMPurify from "isomorphic-dompurify";
import styles from "./EventPage.module.css";
import { getRouteApi } from "@tanstack/react-router";
import { getImageUrl } from "@/constants/config";
import {
  FiMapPin,
  FiArrowUpRight,
  FiGlobe,
  FiInstagram,
  FiTwitter,
  FiLinkedin,
  FiYoutube,
  FiMessageCircle,
} from "react-icons/fi";
import { formatEventDates } from "./utils/formatters";
import RegistrationCard from "./components/RegistrationCard";
import CalendarButtons from "./components/CalendarButtons";
import EventLocation from "./components/EventLocation";
import HostedBy from "./components/HostedBy";
import CoverGlow from "@/components/CoverGlow";
import { generateBrandTheme } from "@/lib/color";
import { buildBodyThemeCss } from "./functions/buildBodyThemeCss";

const routeApi = getRouteApi("/$eventSlug/");

export default function EventPage() {
  const data = routeApi.useLoaderData();
  const ticketSelection = routeApi.useSearch();
  const { event, user, availability } = data;
  const isAssociated = Boolean(event.isAssociated);

  const { formattedDate, formattedTime, monthShort, dayNumber } =
    formatEventDates(event.startDate, event.endDate);

  const eventFont = event.theme?.fontFamily;
  const bodyThemeCss = buildBodyThemeCss(
    generateBrandTheme(event.theme?.color),
  );

  const locationData =
    typeof event.locationDetails === "string"
      ? (() => {
          try {
            return JSON.parse(event.locationDetails);
          } catch {
            return {};
          }
        })()
      : event.locationDetails || {};
  const { city, state, name } = locationData;

  const socialLinksData =
    typeof event.socialLinks === "string"
      ? (() => {
          try {
            return JSON.parse(event.socialLinks);
          } catch {
            return {};
          }
        })()
      : event.socialLinks || {};

  const socialItems = [
    {
      key: "website",
      url: socialLinksData.website,
      label: "Website",
      icon: FiGlobe,
    },
    {
      key: "instagram",
      url: socialLinksData.instagram,
      label: "Instagram",
      icon: FiInstagram,
    },
    {
      key: "twitter",
      url: socialLinksData.twitter,
      label: "X / Twitter",
      icon: FiTwitter,
    },
    {
      key: "linkedin",
      url: socialLinksData.linkedin,
      label: "LinkedIn",
      icon: FiLinkedin,
    },
    {
      key: "youtube",
      url: socialLinksData.youtube,
      label: "YouTube",
      icon: FiYoutube,
    },
    {
      key: "community",
      url: socialLinksData.community,
      label: "Community",
      icon: FiMessageCircle,
    },
  ].filter(
    (
      item,
    ): item is {
      key: string;
      url: string;
      label: string;
      icon: typeof FiGlobe;
    } =>
      Boolean(
        item.url && typeof item.url === "string" && item.url.trim().length > 0,
      ),
  );

  const calendarEvent = {
    title: event.title,
    startDate: event.startDate,
    endDate: event.endDate,
    description: event.description,
    locationDetails: locationData,
    locationType: event.locationType,
    slug: event.slug,
  };

  return (
    <>
      {/* Brand colors live on the body so portaled UI (modals, menus) shares them. */}
      <style dangerouslySetInnerHTML={{ __html: bodyThemeCss }} />
      <div
        className={styles.pageWrapper}
        style={
          {
            "--event-font": eventFont || "'Inter', sans-serif",
            fontFamily: eventFont || "inherit",
          } as React.CSSProperties
        }
      >
        <div className={styles.page}>
          <div className={styles.contentContainer}>
            {/* Left Column */}
            <div className={styles.leftColumn}>
              <div className={styles.posterWrapper}>
                {event.coverImage && (
                  <CoverGlow src={getImageUrl(event.coverImage)} />
                )}
                {event.coverImage ? (
                  <img
                    src={getImageUrl(event.coverImage)}
                    alt={event.title}
                    className={styles.posterImage}
                  />
                ) : (
                  <div
                    className={styles.posterImage}
                    style={{ backgroundColor: "var(--brand-80-translucent)" }}
                  />
                )}
              </div>
              <HostedBy eventId={event.id} />
              {socialItems.length > 0 && (
                <div
                  className={styles.socialSection}
                  data-testid="event-social-links"
                >
                  <div className={styles.socialList}>
                    {socialItems.map(({ key, url, label, icon: Icon }) => (
                      <a
                        key={key}
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={styles.socialLink}
                        aria-label={label}
                        title={label}
                        data-testid={`social-link-${key}`}
                      >
                        <Icon size={16} />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right Column */}
            <div className={styles.rightColumn}>
              <div className={styles.headerSection}>
                <h1 className={styles.title} style={{ fontFamily: eventFont }}>
                  {event.title}
                </h1>

                <div className={styles.metaInfo}>
                  <div className={styles.metaItem}>
                    <div className={styles.calendarChip}>
                      <span className={styles.calendarMonth}>{monthShort}</span>
                      <span className={styles.calendarDay}>{dayNumber}</span>
                    </div>
                    <div className={styles.metaText}>
                      <span className={styles.metaPrimary}>
                        {formattedDate}
                      </span>
                      <span className={styles.metaSecondary}>
                        {formattedTime}
                      </span>
                    </div>
                  </div>

                  <a
                    href={
                      locationData.placeId
                        ? `https://www.google.com/maps/search/?api=1&query=${locationData.lat || ""},${locationData.lng || ""}&query_place_id=${locationData.placeId}`
                        : "#"
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${styles.metaItem} ${styles.clickableMetaItem}`}
                  >
                    <div className={styles.metaIcon}>
                      <FiMapPin size={18} />
                    </div>
                    <div className={styles.metaText}>
                      <span className={styles.metaPrimary}>
                        {event.locationType === "online"
                          ? "Online Event"
                          : name || "Register to See Address"}
                        {event.locationType !== "online" && (
                          <FiArrowUpRight className={styles.linkArrow} />
                        )}
                      </span>
                      {event.locationType !== "online" && (
                        <span className={styles.metaSecondary}>
                          {city}, {state}
                        </span>
                      )}
                    </div>
                  </a>
                </div>

                {/* Add to Calendar */}
                <CalendarButtons event={calendarEvent} />
              </div>

              {/* Registration Card Component */}
              <RegistrationCard
                event={event}
                user={user}
                isAssociated={isAssociated}
                availability={availability}
                initialSelection={ticketSelection}
              />

              {/* About Section */}
              <div className={styles.aboutSection}>
                <div className={styles.sectionTitle}>About</div>
                <div
                  className={`${styles.aboutContent} prose prose-invert`}
                  dangerouslySetInnerHTML={{
                    __html: DOMPurify.sanitize(
                      event.description || "No description provided.",
                    ),
                  }}
                />
              </div>

              {/* Location Section Component */}
              <EventLocation event={event} locationData={locationData} />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
