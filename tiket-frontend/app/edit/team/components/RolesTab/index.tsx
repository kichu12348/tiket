import { getErrorMessage } from "@/lib/errors";

import { useState, useEffect, useCallback } from "react";
import { getRoles, createRole, updateRole, deleteRole } from "@/api/team";
import type { EventRole } from "@/types/team";
import { toast } from "sonner";
import {
  CheckCircle2,
  Edit2,
  Plus,
  ShieldAlert,
  Trash2,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import styles from "./RolesTab.module.css";
import { confirm } from "@/components/ConfirmModal";
import RoleModal from "./components/RoleModal";
import type { RoleFormValues } from "./components/RoleModal";
import { getPermissionLabel } from "../../functions/permissions";

export default function RolesTab({ eventId }: { eventId: string }) {
  const [roles, setRoles] = useState<EventRole[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [editingRole, setEditingRole] = useState<EventRole | null>(null);
  const [expandedRoles, setExpandedRoles] = useState<string[]>([]);

  const fetchRoles = useCallback(async () => {
    return getRoles(eventId)
      .then(async (data) => {
        setRoles(data);
      })
      .catch((_error: unknown) => {
        toast.error("Failed to load roles");
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, [eventId]);

  useEffect(() => {
    void fetchRoles();
  }, [fetchRoles]);

  const toggleExpand = (roleId: string) => {
    setExpandedRoles((prev) =>
      prev.includes(roleId)
        ? prev.filter((id) => id !== roleId)
        : [...prev, roleId],
    );
  };

  const openModal = (role?: EventRole) => {
    setEditingRole(role ?? null);
    setIsModalOpen(true);
  };

  const handleSave = async (values: RoleFormValues) => {
    try {
      if (editingRole) {
        await updateRole(eventId, editingRole.id, values);
        toast.success("Role updated successfully");
      } else {
        await createRole(eventId, values);
        toast.success("Role created successfully");
      }
      setIsModalOpen(false);
      void fetchRoles();
    } catch (error: unknown) {
      toast.error(getErrorMessage(error) || "Failed to save role");
    }
  };
  const handleDelete = async (roleId: string) => {
    await confirm("Are you sure you want to delete this role?", {
      confirmText: "Delete Role",
      cancelText: "Cancel",
      danger: true,
      onConfirm: async () => {
        try {
          await deleteRole(eventId, roleId);
          toast.success("Role deleted");
          fetchRoles();
        } catch (error: unknown) {
          toast.error(getErrorMessage(error) || "Failed to delete role");
        }
      },
    });
  };

  if (isLoading) {
    return (
      <div style={{ color: "var(--text-secondary)" }}>Loading roles...</div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h3 className={styles.sectionTitle}>Event Roles</h3>
        <button
          className={styles.primaryBtn}
          onClick={() => openModal()}
          data-testid="create-role-btn"
        >
          <Plus size={18} /> Create Role
        </button>
      </div>

      <div className={styles.grid}>
        {roles.length === 0 ? (
          <div className={styles.emptyState}>
            <div className={styles.emptyIconWrapper}>
              <ShieldAlert size={32} strokeWidth={1.5} />
            </div>
            <p className={styles.emptyTitle}>No roles created yet</p>
            <p className={styles.emptyDesc}>
              Create roles and assign permissions to build your team.
            </p>
          </div>
        ) : (
          roles.map((role) => (
            <div key={role.id} className={styles.roleCard}>
              <div className={styles.roleHeader}>
                <span className={styles.roleName}>{role.name}</span>
                <div className={styles.actions}>
                  <button
                    className={styles.iconBtn}
                    onClick={() => openModal(role)}
                    title="Edit Role"
                  >
                    <Edit2 size={16} />
                  </button>
                  <button
                    className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
                    onClick={() => handleDelete(role.id)}
                    title="Delete Role"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>

              <button
                className={styles.expandBtn}
                onClick={() => toggleExpand(role.id)}
              >
                {expandedRoles.includes(role.id) ? (
                  <>
                    <ChevronUp size={16} /> Hide Permissions
                  </>
                ) : (
                  <>
                    <ChevronDown size={16} /> View Permissions
                  </>
                )}
              </button>

              {expandedRoles.includes(role.id) && (
                <div className={styles.permList}>
                  {role.permissions?.length > 0 ? (
                    role.permissions.map((p) => {
                      const label = getPermissionLabel(p);
                      return (
                        <div key={p} className={styles.permItem}>
                          <CheckCircle2
                            size={14}
                            className={styles.checkIcon}
                          />
                          <span>{label}</span>
                        </div>
                      );
                    })
                  ) : (
                    <span
                      style={{
                        color: "var(--text-muted)",
                        fontSize: "0.9rem",
                      }}
                    >
                      No permissions assigned.
                    </span>
                  )}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      <RoleModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        role={editingRole}
        onSubmit={handleSave}
      />
    </div>
  );
}
