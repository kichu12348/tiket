import type {
  EventTheme,
  LocationDetails,
  CreateEventPayload,
  EventSocialLinks,
} from "@/types/event";
import { getErrorMessage } from "@/lib/errors";

import type React from "react";
import { useState, useRef } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  ImagePlus,
  Globe,
  Lock,
  MapPin,
  Users,
  CheckCircle,
  Type,
  CalendarClock,
  CalendarCheck,
} from "lucide-react";
import {
  FiGlobe,
  FiInstagram,
  FiTwitter,
  FiLinkedin,
  FiYoutube,
  FiMessageCircle,
} from "react-icons/fi";
import styles from "./Create.module.css";
import { getSignedUrl, uploadToCDN, createEvent } from "@/api/events";
import { extractImagePalette } from "@/lib/color";
import { useBodyBrandTheme } from "@/hooks/useBodyBrandTheme";

// Custom components
import CoverGlow from "@/components/CoverGlow";
import DateRangeBlock from "@/components/DateRangeBlock";
import FontPicker from "@/components/FontPicker";
import ColorPicker from "@/components/ColorPicker";
import LocationPicker from "@/components/LocationPicker";
import DescriptionModal from "@/components/DescriptionModal";
import DOMPurify from "isomorphic-dompurify";
import Dropdown from "@/components/Dropdown";
import Switch from "@/components/Switch";
import { toast } from "sonner";
import { randomStr } from "@/lib/utils";
import {
  validateEventPayload,
  normalizeSocialLinks,
} from "@/lib/validators/event";

const FALLBACK_COLOR = "#52525b";

const DEFAULT_THEME: EventTheme = {
  preset: "minimal",
  mode: "dark",
  color: FALLBACK_COLOR,
  extractedPalette: null,
  fontFamily: "'Inter', sans-serif",
};

export default function CreateEventPage() {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // State
  const [theme, setTheme] = useState<EventTheme>(DEFAULT_THEME);
  const [coverSeedColor, setCoverSeedColor] = useState<string | null>(null);
  const [coverImageUrl, setCoverImageUrl] = useState<string>("");
  const [coverImageFile, setCoverImageFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");

  // Brand colors apply only once a cover image is set
  useBodyBrandTheme(coverImageUrl ? theme.color : null);

  // Date/Time State
  const [startDate, setStartDate] = useState(() => new Date().toISOString());
  const [endDate, setEndDate] = useState(() =>
    new Date(Date.now() + 86400000).toISOString(),
  );
  const [timezone, setTimezone] = useState(
    Intl.DateTimeFormat().resolvedOptions().timeZone,
  );

  // Registration Date/Time State
  const [regStartDate, setRegStartDate] = useState(() =>
    new Date().toISOString(),
  );
  const [regEndDate, setRegEndDate] = useState(() =>
    new Date(Date.now() + 3600000).toISOString(),
  );

  const [locationType, setLocationType] = useState<
    "online" | "offline" | "hybrid"
  >("offline");
  const [locationDetails, setLocationDetails] =
    useState<LocationDetails | null>(null);
  const [virtualLink, setVirtualLink] = useState("");
  const [description, setDescription] = useState("");
  const [isDescModalOpen, setIsDescModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [requireApproval, setRequireApproval] = useState(false);
  const [capacity, setCapacity] = useState("");
  const [visibility, setVisibility] = useState<"public" | "private">("public");
  const [socialLinks, setSocialLinks] = useState<EventSocialLinks>({});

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
      const url = URL.createObjectURL(file);
      setCoverImageUrl(url);

      extractImagePalette(url)
        .then(({ seedColor, palette }) => {
          setCoverSeedColor(seedColor);
          setTheme((t) => ({
            ...t,
            color: seedColor,
            extractedPalette: palette,
          }));
        })
        .catch((e) => {
          console.error("Error extracting color:", e);
          setCoverSeedColor(null);
          setTheme((t) => ({ ...t, extractedPalette: null }));
        });
    }
  };

  const handleResetColor = () => {
    setTheme((t) => ({ ...t, color: coverSeedColor ?? FALLBACK_COLOR }));
  };

  const handleCreate = async () => {
    try {
      setIsSubmitting(true);

      // --- VALIDATIONS ---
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

      let finalCoverImage = null;

      if (coverImageFile) {
        toast.info("Uploading cover image...");
        try {
          const contentType = coverImageFile.type || "image/jpeg";
          const {
            url: signedUrl,
            max_size,
            filename: cdnUrl,
            fileUrl,
          } = await getSignedUrl(coverImageFile.name, contentType, {
            objType: "banner",
          });

          if (coverImageFile.size / 1024 / 1024 > max_size) {
            toast.error(`Image size must be less than ${max_size}MB`);
            setIsSubmitting(false);
            return;
          }

          const { filename } = await uploadToCDN(
            signedUrl,
            coverImageFile,
            fileUrl || cdnUrl,
          );
          finalCoverImage = filename;
        } catch (err) {
          console.error("Failed to upload image to CDN:", err);
          toast.error("Failed to upload cover image. Please try again.");
          setIsSubmitting(false);
          return;
        }
      }

      const payload: CreateEventPayload = {
        title: title || "Untitled Event",
        description,
        coverImage: finalCoverImage,
        locationType,
        locationDetails:
          locationType === "online"
            ? { link: virtualLink }
            : locationType === "hybrid"
              ? { ...(locationDetails || {}), link: virtualLink }
              : locationDetails,
        socialLinks: normalizedSocial,
        startDate,
        endDate,
        timezone,
        registrationStart: regStartDate,
        registrationEnd: regEndDate,
        requireApproval,
        capacity: capacity ? parseInt(capacity, 10) : null,
        theme,
        status: "draft",
        slug: randomStr(5),
      };

      const res = await createEvent(payload);

      if (res.status === 201) {
        toast.success("Event created successfully!");
        navigate({
          to: "/edit/$eventId/overview",
          params: { eventId: res.data.id },
        });
      } else {
        toast.error("Failed to create event. Please try again.");
      }
    } catch (error: unknown) {
      console.error("Error creating event:", error);
      const errorMessage =
        getErrorMessage(error) || "An error occurred while creating the event.";
      toast.error(errorMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className={styles.page} style={{ fontFamily: theme.fontFamily }}>
      <div className={styles.container}>
        {/* Left Pane */}
        <div className={styles.leftPane}>
          <div className={styles.coverWrap}>
            {coverImageUrl && <CoverGlow src={coverImageUrl} />}
            <div
              className={`${styles.imageUploadBlock} ${coverImageUrl ? styles.imageUploadBlockFilled : ""}`}
              onClick={() => fileInputRef.current?.click()}
              style={{
                borderWidth: coverImageUrl ? "0px" : "1px",
              }}
            >
              {coverImageUrl ? (
                <img
                  src={coverImageUrl}
                  alt="Cover Preview"
                  className={styles.uploadedImage}
                />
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
          <div className={styles.topToggles}>
            <div className={styles.togglePill}>
              <Dropdown
                options={[
                  {
                    label: "Public",
                    value: "public",
                    LeftComponent: <Globe size={14} />,
                    desc: "Anyone can find this event",
                  },
                  {
                    label: "Private",
                    value: "private",
                    LeftComponent: <Lock size={14} />,
                    desc: "Only people with the link can register",
                  },
                ]}
                value={visibility}
                onChange={(value) =>
                  setVisibility(value as "public" | "private")
                }
              />
            </div>
          </div>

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
                  ? "var(--color-text-primary)"
                  : "rgba(255, 255, 255, 0.4)",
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
            <div className={styles.optionRow}>
              <div className={styles.iconCol}>
                <FiGlobe size={18} />
              </div>
              <input
                type="text"
                placeholder="Personal Website (https://...)"
                aria-label="Website"
                className={styles.subInput}
                value={socialLinks.website || ""}
                onChange={(e) => handleSocialChange("website", e.target.value)}
              />
            </div>

            <div className={styles.optionRow}>
              <div className={styles.iconCol}>
                <FiInstagram size={18} />
              </div>
              <input
                type="text"
                placeholder="Instagram (@handle or URL)"
                aria-label="Instagram"
                className={styles.subInput}
                value={socialLinks.instagram || ""}
                onChange={(e) =>
                  handleSocialChange("instagram", e.target.value)
                }
              />
            </div>

            <div className={styles.optionRow}>
              <div className={styles.iconCol}>
                <FiTwitter size={18} />
              </div>
              <input
                type="text"
                placeholder="X / Twitter (@handle or URL)"
                aria-label="X / Twitter"
                className={styles.subInput}
                value={socialLinks.twitter || ""}
                onChange={(e) => handleSocialChange("twitter", e.target.value)}
              />
            </div>

            <div className={styles.optionRow}>
              <div className={styles.iconCol}>
                <FiLinkedin size={18} />
              </div>
              <input
                type="text"
                placeholder="LinkedIn (profile or page URL)"
                aria-label="LinkedIn"
                className={styles.subInput}
                value={socialLinks.linkedin || ""}
                onChange={(e) => handleSocialChange("linkedin", e.target.value)}
              />
            </div>

            <div className={styles.optionRow}>
              <div className={styles.iconCol}>
                <FiYoutube size={18} />
              </div>
              <input
                type="text"
                placeholder="YouTube (@channel or channel URL)"
                aria-label="YouTube"
                className={styles.subInput}
                value={socialLinks.youtube || ""}
                onChange={(e) => handleSocialChange("youtube", e.target.value)}
              />
            </div>

            <div className={styles.optionRow}>
              <div className={styles.iconCol}>
                <FiMessageCircle size={18} />
              </div>
              <input
                type="text"
                placeholder="Community (Discord, WhatsApp, Telegram invite)"
                aria-label="Community"
                className={styles.subInput}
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
            onClick={handleCreate}
            disabled={isSubmitting}
            style={{ marginTop: "1rem" }}
          >
            {isSubmitting ? "Creating..." : "Create Event"}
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
