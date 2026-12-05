import { useRef, useState } from "react";
import Modal from "@/components/Modal";
import { Checkbox } from "@/components/ui/checkbox";
import type { EventRole } from "@/types/team";
import {
  ALL_PERMISSION_IDS,
  PERMISSION_GROUPS,
} from "../../../../functions/permissions";
import styles from "./RoleModal.module.css";

export interface RoleFormValues {
  name: string;
  permissions: string[];
}

interface RoleModalProps {
  isOpen: boolean;
  onClose: () => void;
  role: EventRole | null;
  onSubmit: (values: RoleFormValues) => Promise<void>;
}

function RoleModalContent({
  isOpen,
  onClose,
  role,
  onSubmit,
}: RoleModalProps) {
  const [name, setName] = useState(role?.name ?? "");
  const [selected, setSelected] = useState<string[]>(role?.permissions ?? []);
  const [isSaving, setIsSaving] = useState(false);
  const inFlight = useRef(false);

  const allSelected = selected.length === ALL_PERMISSION_IDS.length;
  const canSubmit = name.trim().length > 0 && !isSaving;

  const togglePermission = (id: string) => {
    setSelected((previous) =>
      previous.includes(id)
        ? previous.filter((item) => item !== id)
        : [...previous, id],
    );
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit || inFlight.current) return;
    inFlight.current = true;
    setIsSaving(true);
    try {
      await onSubmit({ name: name.trim(), permissions: selected });
    } finally {
      inFlight.current = false;
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={role ? "Edit Role" : "Create Role"}
      width={500}
      className={styles.shell}
      headerClassName={styles.header}
      withoutPadding
    >
      <form className={styles.form} onSubmit={handleSubmit}>
        <div className={`${styles.body} scrollbar`}>
          <p className={styles.intro}>
            A role decides what a team member can see and change in this event.
          </p>

          <div className={styles.field}>
            <label htmlFor="role-name" className={styles.label}>
              Role name
            </label>
            <input
              id="role-name"
              type="text"
              className={styles.input}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Volunteer"
              maxLength={100}
              autoFocus
              data-testid="role-name-input"
            />
          </div>

          <div className={styles.permissionsHeader}>
            <span className={styles.label}>Permissions</span>
            <div className={styles.permissionsMeta}>
              <span className={styles.count} data-testid="role-perm-count">
                {selected.length} of {ALL_PERMISSION_IDS.length} selected
              </span>
              <button
                type="button"
                className={styles.linkBtn}
                onClick={() => setSelected(allSelected ? [] : ALL_PERMISSION_IDS)}
                data-testid="role-select-all"
              >
                {allSelected ? "Clear all" : "Select all"}
              </button>
            </div>
          </div>

          {PERMISSION_GROUPS.map((group) => (
            <fieldset key={group.id} className={styles.group}>
              <legend className={styles.groupLabel}>{group.label}</legend>
              {group.permissions.map((permission) => (
                <label
                  key={permission.id}
                  htmlFor={`perm-${permission.id}`}
                  className={`${styles.permRow} ${
                    selected.includes(permission.id) ? styles.permRowActive : ""
                  }`}
                >
                  <span className={styles.permText}>
                    <span className={styles.permName}>{permission.label}</span>
                    <span className={styles.permDesc}>
                      {permission.description}
                    </span>
                  </span>
                  <Checkbox
                    id={`perm-${permission.id}`}
                    checked={selected.includes(permission.id)}
                    onCheckedChange={() => togglePermission(permission.id)}
                    data-testid={`perm-checkbox-${permission.id}`}
                  />
                </label>
              ))}
            </fieldset>
          ))}
        </div>

        <div className={styles.footer}>
          <button type="button" className={styles.secondaryBtn} onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            className={styles.primaryBtn}
            disabled={!canSubmit}
            data-testid="role-submit-btn"
          >
            {isSaving ? "Saving..." : role ? "Save Changes" : "Create Role"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default function RoleModal(props: RoleModalProps) {
  return props.isOpen ? (
    <RoleModalContent key={props.role?.id ?? "new"} {...props} />
  ) : null;
}
