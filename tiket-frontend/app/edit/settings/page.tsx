import { getErrorMessage } from "@/lib/errors";
import { useState } from "react";
import type { ReactNode } from "react";

import { useEventStore } from "@/store/useEventStore";
import { updateEvent, updateEventSlug } from "@/api/events";
import { toast } from "sonner";
import { Activity, Globe, CheckCircle2 } from "lucide-react";
import Switch from "@/components/Switch";
import Dropdown from "@/components/Dropdown";
import SettingsSection from "./components/SettingsSection";
import SettingRow from "./components/SettingRow";
import { prepareSlug, sanitizeSlugInput } from "./functions/slug";
import styles from "./Settings.module.css";
import type { Event } from "@/types/event";

type EventStatus = Event["status"];

const STATUS_OPTIONS: { label: string; value: EventStatus; LeftComponent: ReactNode }[] = [
  { label: "Draft", value: "draft", LeftComponent: <Activity size={14} /> },
  { label: "Published", value: "published", LeftComponent: <Globe size={14} /> },
  { label: "Completed", value: "completed", LeftComponent: <CheckCircle2 size={14} /> },
];

interface SettingsEvent extends Event {
  overbookingLimit?: number;
}

function SettingsForm({ event }: { event: Event }) {
  const { updateEventLocally } = useEventStore();
  const settingsEvent = event as SettingsEvent;

  const [slug, setSlug] = useState(event.slug);
  const [requireApproval, setRequireApproval] = useState(event.requireApproval);
  const [status, setStatus] = useState<EventStatus>(event.status);
  const [overbookingLimit, setOverbookingLimit] = useState<number>(
    settingsEvent.overbookingLimit ?? 0,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmittingSlug, setIsSubmittingSlug] = useState(false);

  const hasChanges = () => {
    if (!event) return false;
    const initialOverbooking = settingsEvent.overbookingLimit ?? 0;
    return (
      status !== event.status ||
      requireApproval !== event.requireApproval ||
      overbookingLimit !== initialOverbooking
    );
  };

  const handleSaveSlug = async () => {
    if (!event || slug === event.slug) return;

    const { slug: newSlug, error } = prepareSlug(slug);
    if (error) {
      toast.error(error);
      return;
    }

    setSlug(newSlug);
    if (newSlug === event.slug) {
      return;
    }
    try {
      setIsSubmittingSlug(true);
      const { message, slug: newSlugVal } = await updateEventSlug(
        event.id,
        newSlug,
      );
      updateEventLocally({ slug: newSlugVal });
      toast.success(message);
    } catch (error: unknown) {
      toast.error(getErrorMessage(error) || "Failed to update slug.");
    } finally {
      setIsSubmittingSlug(false);
    }
  };

  const handleSave = async () => {
    if (!event) return;

    try {
      setIsSubmitting(true);

      const payload = {
        requireApproval,
        status,
        overbookingLimit: Number(overbookingLimit) || 0,
      };

      const updated = await updateEvent(event.id, payload);
      updateEventLocally({ ...updated });
      toast.success("Settings updated successfully!");
    } catch (error: unknown) {
      toast.error(getErrorMessage(error) || "Failed to update settings.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!event) return null;

  const eventHost =
    typeof window !== "undefined" ? window.location.host : "";

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Settings</h1>
        <p className={styles.subtitle}>
          The link, registration rules and visibility of this event.
        </p>
      </header>

      <SettingsSection
        title="Event link"
        description="Personalize the link to your event page."
      >
        <div className={styles.slugRow}>
          <div className={styles.slugField}>
            <span className={styles.slugPrefix}>{eventHost}/</span>
            <input
              type="text"
              className={styles.slugInput}
              value={slug}
              onChange={(e) => setSlug(sanitizeSlugInput(e.target.value))}
              placeholder="my-awesome-event"
              aria-label="Event URL slug"
            />
          </div>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={handleSaveSlug}
            disabled={isSubmittingSlug || slug === event.slug}
          >
            {isSubmittingSlug ? "Saving..." : "Update"}
          </button>
        </div>
        <span className={styles.helpText}>
          Only lowercase letters, numbers and hyphens, at least 3 characters.
        </span>
      </SettingsSection>

      <SettingsSection
        title="Registration"
        description="Who can sign up and what state the event is in."
        footer={
          <>
            {hasChanges() && (
              <span className={styles.unsaved}>You have unsaved changes</span>
            )}
            <button
              type="button"
              className={styles.btnPrimary}
              onClick={handleSave}
              disabled={isSubmitting || !hasChanges()}
            >
              {isSubmitting ? "Saving..." : "Save changes"}
            </button>
          </>
        }
      >
        <SettingRow
          title="Event status"
          description="Draft events are hidden. Published events accept registrations."
          stackOnMobile
        >
          <div className={styles.statusControl}>
            <Dropdown<EventStatus>
              borderless
              btnWidth="100%"
              options={STATUS_OPTIONS}
              value={status}
              onChange={setStatus}
            />
          </div>
        </SettingRow>

        <SettingRow
          title="Require manual approval"
          description="Attendees must be approved by you before they receive a ticket."
          controlId="require-approval"
        >
          <Switch
            id="require-approval"
            checked={requireApproval}
            onChange={setRequireApproval}
          />
        </SettingRow>

        <SettingRow
          title="Overbooking limit"
          description="Extra registrations allowed beyond capacity before checkout closes."
          controlId="overbooking-limit"
          stackOnMobile
        >
          <input
            id="overbooking-limit"
            type="number"
            min={0}
            className={styles.numberInput}
            value={overbookingLimit}
            onChange={(e) =>
              setOverbookingLimit(Math.max(0, parseInt(e.target.value, 10) || 0))
            }
            placeholder="0"
          />
        </SettingRow>
      </SettingsSection>

    </div>
  );
}

export default function EditSettingsPage() {
  const event = useEventStore((state) => state.event);
  return event ? <SettingsForm key={event.id} event={event} /> : null;
}
