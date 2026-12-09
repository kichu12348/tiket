import { getErrorMessage } from "@/lib/errors";
import type React from "react";
import { useState, useRef } from "react";
import { Link } from "@tanstack/react-router";
import {
  ImagePlus,
  MapPin,
  Users,
  CheckCircle,
  Type,
  CalendarClock,
  CalendarCheck,
  ChevronLeft,
  Globe,
} from "lucide-react";
import {
  FiGlobe,
  FiInstagram,
  FiTwitter,
  FiLinkedin,
  FiYoutube,
  FiMessageCircle,
} from "react-icons/fi";
import styles from "./Details.module.css";
import { getSignedUrl, uploadToCDN, updateEvent } from "@/api/events";
import { extractImagePalette } from "@/lib/color";
import { useBodyBrandTheme } from "@/hooks/useBodyBrandTheme";

import CoverGlow from "@/components/CoverGlow";
import DateRangeBlock from "@/components/DateRangeBlock";
import FontPicker from "@/components/FontPicker";
import ColorPicker from "@/components/ColorPicker";
import LocationPicker from "@/components/LocationPicker";
import DescriptionModal from "@/components/DescriptionModal";
import DOMPurify from "isomorphic-dompurify";

import Switch from "@/components/Switch";
import { toast } from "sonner";
import {
  validateEventPayload,
  normalizeSocialLinks,
} from "@/lib/validators/event";
import { useEventStore } from "@/store/useEventStore";
import Image from "@/components/Image";
import { getImageUrl } from "@/constants/config";
import type {
  Event,
  EventTheme,
  LocationDetails,
  EventSocialLinks,
} from "@/types/event";

const FALLBACK_COLOR = "#52525b";

function DetailsForm({ event }: { event: Event }) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { updateEventLocally } = useEventStore();

  // State
  const [theme, setTheme] = useState<EventTheme>(event.theme);
  const [coverImageUrl, setCoverImageUrl] = useState<string>(
    event.coverImage ? getImageUrl(event.coverImage) : "",
  );
  const [coverImageFile, setCoverImageFile] = useState<File | null>(null);
  const [title, setTitle] = useState(event.title);

  // Brand colors apply only once a cover image is set
  useBodyBrandTheme(coverImageUrl ? theme.color : null);

  // Date/Time State
  const [startDate, setStartDate] = useState(event.startDate);
  const [endDate, setEndDate] = useState(event.endDate);
  const [timezone, setTimezone] = useState(event.timezone);

  // Registration Date/Time State
  const [regStartDate, setRegStartDate] = useState(
    event.registrationStart || event.startDate,
  );
  const [regEndDate, setRegEndDate] = useState(
    event.registrationEnd || event.startDate,
  );

  const [locationType, setLocationType] = useState<
    "online" | "offline" | "hybrid"
  >(event.locationType);
  const [locationDetails, setLocationDetails] =
    useState<LocationDetails | null>(event.locationDetails);
  const [virtualLink, setVirtualLink] = useState(
    event.locationDetails?.link || "",
  );
  const [description, setDescription] = useState(event.description || "");
  const [isDescModalOpen, setIsDescModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [requireApproval, setRequireApproval] = useState(event.requireApproval);
  const [capacity, setCapacity] = useState(event.capacity?.toString() || "");
  const [socialLinks, setSocialLinks] = useState<EventSocialLinks>(
    event.socialLinks || {},
  );

  const handleSocialChange = (field: keyof EventSocialLinks, value: string) => {
    setSocialLinks((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setCoverImageFile(file);
      const objectUrl = URL.createObjectURL(file);
      setCoverImageUrl(objectUrl);

      extractImagePalette(objectUrl)
        .then(({ seedColor, palette }) => {
          setTheme((t) => ({
            ...t,
            color: seedColor,
            extractedPalette: palette,
          }));
        })
        .catch((err) => {
          console.error("Could not extract image palette", err);
          setTheme((t) => ({ ...t, extractedPalette: null }));
        });
    }
  };

  const handleResetColor = () => {
    if (!coverImageUrl) {
      setTheme((t) => ({ ...t, color: FALLBACK_COLOR }));
      return;
    }
    extractImagePalette(coverImageUrl)
      .then(({ seedColor }) => {
        setTheme((t) => ({ ...t, color: seedColor }));
      })
      .catch((err) => {
        console.error("Could not extract image palette", err);
      });
  };

  const handleSave = async () => {
    const validationError = validateEventPayload({
      title,
      startDate,
      endDate,
      regStartDate,
      regEndDate,
      capacity,
    });

    if (validationError) {
      toast.error(validationError);
      return;
    }

    setIsSubmitting(true);

    try {
      const normalizedSocial = normalizeSocialLinks(socialLinks);

      const validationError = validateEventPayload({
        title,
        startDate,
        endDate,
        regStartDate,
        regEndDate,
        capacity,
        socialLinks,
      });

      if (validationError) {
        toast.error(validationError);
        setIsSubmitting(false);
        return;
      }

      let finalLocationDetails: LocationDetails | null =
        locationDetails || null;
      if (locationType === "online") {
        finalLocationDetails = {
          link: virtualLink,
        };
      } else if (locationType === "hybrid") {
        finalLocationDetails = {
          ...(locationDetails || {}),
          link: virtualLink,
        };
      }

      let finalCoverImage = event.coverImage;

      if (coverImageFile) {
        toast.info("Uploading cover image...");
        try {
          const contentType = coverImageFile.type || "image/jpeg";
          const { url: signedUrl, max_size } = await getSignedUrl(
            coverImageFile.name,
            contentType,
          );

          if (coverImageFile.size / 1024 / 1024 > max_size) {
            toast.error(`Image size must be less than ${max_size}MB`);
            setIsSubmitting(false);
            return;
          }

          const { filename } = await uploadToCDN(signedUrl, coverImageFile);
          finalCoverImage = filename;
        } catch (err) {
          console.error("Failed to upload image to CDN:", err);
          toast.error("Failed to upload cover image. Please try again.");
          setIsSubmitting(false);
          return;
        }
      }

      const payload = {
        title: title || "Untitled Event",
        description,
        coverImage: finalCoverImage,
        locationType,
        locationDetails: finalLocationDetails,
        socialLinks: normalizedSocial,
        startDate,
        endDate,
        timezone,
        registrationStart: regStartDate,
        registrationEnd: regEndDate,
        requireApproval,
        capacity: capacity ? parseInt(capacity, 10) : null,
        theme,
      };

      const updated = await updateEvent(event.id, payload);
      updateEventLocally(updated);
      toast.success("Event updated successfully!");
      setCoverImageFile(null);
    } catch (error: unknown) {
      console.error("Error updating event:", error);
      toast.error(
        getErrorMessage(error) || "An error occurred while saving the event.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!event) return null;

  return (
    <div className={styles.page} style={{ fontFamily: theme.fontFamily }}>
      <div className={styles.header}>
        <Link
          to="/edit/$eventId/overview"
          params={{ eventId: event.id }}
          className={styles.backBtn}
        >
          <ChevronLeft size={18} />
          Back to Dashboard
        </Link>
      </div>

      <div className={styles.container}>
        {/* Left Pane */}
        <div className={styles.leftPane}>
          <div className={styles.coverWrap}>
            {coverImageUrl && <CoverGlow src={coverImageUrl} />}
            <div
              className={`${styles.imageUploadBlock} ${coverImageUrl ? styles.imageUploadBlockFilled : ""}`}
              onClick={() => fileInputRef.current?.click()}
              style={{ borderWidth: coverImageUrl ? "0px" : "1px" }}
            >
              {coverImageUrl ? (
                <div
                  style={{
                    width: "100%",
                    height: "100%",
                    position: "relative",
                  }}
                >
                  {coverImageFile ? (
                    <img
                      src={coverImageUrl}
                      alt="Cover Preview"
                      className={styles.uploadedImage}
                    />
                  ) : (
                    <Image
                      alt="Event cover"
                      src={coverImageUrl}
                      className={styles.uploadedImage}
                    />
                  )}
                </div>
              ) : (
                <div className={styles.uploadIconWrapper}>
                  <ImagePlus size={32} strokeWidth={1.5} />
                  <span style={{ fontSize: "0.9rem" }}>Add Cover Image</span>
                </div>
              )}
              <input
                type="file"
                accept="image/*"
                ref={fileInputRef}
                className={styles.hiddenInput}
                onChange={handleImageUpload}
              />
            </div>
          </div>

          <FontPicker
            value={theme.fontFamily}
            onChange={(fontFamily) => setTheme((t) => ({ ...t, fontFamily }))}
          />
          <ColorPicker
            value={theme.color}
            onChange={(color) => setTheme((t) => ({ ...t, color }))}
            swatches={theme.extractedPalette?.colors}
            reset={handleResetColor}
          />
        </div>

        {/* Right Pane */}
        <div className={styles.rightPane}>
          <input
            type="text"
            placeholder="Event Name"
            className={styles.titleInput}
            style={{ fontFamily: theme.fontFamily }}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />

          {/* Event Date & Time */}
          <div className={styles.sectionLabel}>
            <CalendarClock size={15} strokeWidth={1.8} />
            <span>Event Date & Time</span>
          </div>
          <DateRangeBlock
            startDate={startDate}
            endDate={endDate}
            timezone={timezone}
            onStartDateChange={setStartDate}
            onEndDateChange={setEndDate}
            onTimezoneChange={setTimezone}
          />

          {/* Registration Period */}
          <div className={styles.sectionLabel}>
            <CalendarCheck size={15} strokeWidth={1.8} />
            <span>Registration Period</span>
          </div>
          <DateRangeBlock
            startDate={regStartDate}
            endDate={regEndDate}
            timezone={timezone}
            onStartDateChange={setRegStartDate}
            onEndDateChange={setRegEndDate}
            onTimezoneChange={setTimezone}
            timezonePickerDisabled={true}
          />

          {/* Location Block */}
          <div className={styles.sectionLabel}>
            <MapPin size={15} strokeWidth={1.8} />
            <span>Location</span>
          </div>
          <div className={styles.formBlock}>
            <div style={{ padding: "1rem" }}>
              <LocationPicker
                locationType={locationType}
                locationDetails={locationDetails}
                virtualLink={virtualLink}
                onChangeLocationType={setLocationType}
                onChangeLocationDetails={setLocationDetails}
                onChangeVirtualLink={setVirtualLink}
              />
            </div>
          </div>

          {/* Description Block */}
          <div className={styles.sectionLabel}>
            <Type size={15} strokeWidth={1.8} />
            <span>Description</span>
          </div>
          <div className={styles.formBlock}>
            <div
              className={styles.subInput}
              style={{
                minHeight: "60px",
                cursor: "pointer",
                display: "flex",
                alignItems: "flex-start",
                padding: "1rem",
                color: description
                  ? "var(--text-primary)"
                  : "var(--text-muted)",
                whiteSpace: "pre-wrap",
                wordBreak: "break-word",
              }}
              onClick={() => setIsDescModalOpen(true)}
            >
              {description ? (
                <div
                  className="prose"
                  dangerouslySetInnerHTML={{
                    __html: DOMPurify.sanitize(description),
                  }}
                />
              ) : (
                "Write something..."
              )}
            </div>
          </div>

          {/* Social & Community Links */}
          <div className={styles.sectionLabel}>
            <Globe size={15} strokeWidth={1.8} />
            <span>Social & Community Links</span>
          </div>
          <div className={styles.formBlock}>
            <div className={styles.socialRow}>
              <div className={styles.socialIconCol}>
                <FiGlobe size={16} />
              </div>
              <input
                type="text"
                placeholder="Personal Website (https://...)"
                aria-label="Website"
                className={styles.socialInput}
                value={socialLinks.website || ""}
                onChange={(e) => handleSocialChange("website", e.target.value)}
              />
            </div>

            <div className={styles.socialRow}>
              <div className={styles.socialIconCol}>
                <FiInstagram size={16} />
              </div>
              <input
                type="text"
                placeholder="Instagram (@handle or URL)"
                aria-label="Instagram"
                className={styles.socialInput}
                value={socialLinks.instagram || ""}
                onChange={(e) =>
                  handleSocialChange("instagram", e.target.value)
                }
              />
            </div>

            <div className={styles.socialRow}>
              <div className={styles.socialIconCol}>
                <FiTwitter size={16} />
              </div>
              <input
                type="text"
                placeholder="X / Twitter (@handle or URL)"
                aria-label="X / Twitter"
                className={styles.socialInput}
                value={socialLinks.twitter || ""}
                onChange={(e) => handleSocialChange("twitter", e.target.value)}
              />
            </div>

            <div className={styles.socialRow}>
              <div className={styles.socialIconCol}>
                <FiLinkedin size={16} />
              </div>
              <input
                type="text"
                placeholder="LinkedIn (profile or page URL)"
                aria-label="LinkedIn"
                className={styles.socialInput}
                value={socialLinks.linkedin || ""}
                onChange={(e) => handleSocialChange("linkedin", e.target.value)}
              />
            </div>

            <div className={styles.socialRow}>
              <div className={styles.socialIconCol}>
                <FiYoutube size={16} />
              </div>
              <input
                type="text"
                placeholder="YouTube (@channel or channel URL)"
                aria-label="YouTube"
                className={styles.socialInput}
                value={socialLinks.youtube || ""}
                onChange={(e) => handleSocialChange("youtube", e.target.value)}
              />
            </div>

            <div className={styles.socialRow}>
              <div className={styles.socialIconCol}>
                <FiMessageCircle size={16} />
              </div>
              <input
                type="text"
                placeholder="Community (Discord, WhatsApp, Telegram invite)"
                aria-label="Community"
                className={styles.socialInput}
                value={socialLinks.community || ""}
                onChange={(e) =>
                  handleSocialChange("community", e.target.value)
                }
              />
            </div>
          </div>

          <span className={styles.optionsHeader}>Event Options</span>

          <div className={styles.formBlock}>
            <div className={styles.optionRow}>
              <div className={styles.iconCol}>
                <CheckCircle size={18} />
              </div>
              <div className={styles.optionGroup}>
                <span className={styles.label}>Require Approval</span>
                <Switch
                  checked={requireApproval}
                  onChange={setRequireApproval}
                />
              </div>
            </div>

            <div className={styles.optionRow}>
              <div className={styles.iconCol}>
                <Users size={18} />
              </div>
              <div className={styles.optionGroup}>
                <span className={styles.label}>Capacity</span>
                <input
                  type="number"
                  className={styles.valueInput}
                  placeholder="Unlimited"
                  value={capacity}
                  onChange={(e) => setCapacity(e.target.value)}
                  min="1"
                />
              </div>
            </div>
          </div>

          <button
            className={styles.createBtn}
            onClick={handleSave}
            disabled={isSubmitting}
            style={{ marginTop: "1rem" }}
          >
            {isSubmitting ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </div>

      <DescriptionModal
        isOpen={isDescModalOpen}
        initialValue={description}
        onClose={() => setIsDescModalOpen(false)}
        onSave={(val) => setDescription(val)}
      />
    </div>
  );
}

export default function EditDetailsPage() {
  const event = useEventStore((state) => state.event);
  return event ? <DetailsForm key={event.id} event={event} /> : null;
}
