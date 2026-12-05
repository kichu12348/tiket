import type { EventRole } from "@/types/team";

export interface PermissionOption {
  id: string;
  label: string;
  description: string;
}

export interface PermissionGroup {
  id: string;
  label: string;
  permissions: PermissionOption[];
}

export const PERMISSION_GROUPS: PermissionGroup[] = [
  {
    id: "event",
    label: "Event setup",
    permissions: [
      {
        id: "manage_tickets",
        label: "Manage Tickets",
        description: "Create, edit and close ticket types",
      },
      {
        id: "manage_forms",
        label: "Manage Forms",
        description: "Edit registration questions",
      },
      {
        id: "manage_settings",
        label: "Manage Settings",
        description: "Change event details and settings",
      },
    ],
  },
  {
    id: "guests",
    label: "Guests",
    permissions: [
      {
        id: "view_guests",
        label: "View Guests",
        description: "See the guest list and registrations",
      },
      {
        id: "manage_guests",
        label: "Manage Guests",
        description: "Approve, decline and update guests",
      },
      {
        id: "scan_tickets",
        label: "Scan Tickets",
        description: "Check guests in at the door",
      },
    ],
  },
  {
    id: "money",
    label: "Payments",
    permissions: [
      {
        id: "view_payments",
        label: "View Payments",
        description: "See orders and payout figures",
      },
      {
        id: "manage_refunds",
        label: "Manage Refunds",
        description: "Issue refunds to guests",
      },
    ],
  },
  {
    id: "reach",
    label: "Communication",
    permissions: [
      {
        id: "manage_emails",
        label: "Manage Emails",
        description: "Send and edit event emails",
      },
      {
        id: "view_analytics",
        label: "View Analytics",
        description: "See views, sales and attendance insights",
      },
    ],
  },
  {
    id: "team",
    label: "Team",
    permissions: [
      {
        id: "manage_team",
        label: "Manage Team",
        description: "Invite members and edit roles",
      },
    ],
  },
];

export const ALL_PERMISSIONS: PermissionOption[] = PERMISSION_GROUPS.flatMap(
  (group) => group.permissions,
);

export const ALL_PERMISSION_IDS: string[] = ALL_PERMISSIONS.map(
  (permission) => permission.id,
);

export function getPermissionLabel(id: string): string {
  return ALL_PERMISSIONS.find((permission) => permission.id === id)?.label ?? id;
}

/** One-line summary of a role's access, e.g. "Manage Tickets, View Guests +2 more". */
export function summarizeRolePermissions(
  role: Pick<EventRole, "permissions">,
  previewCount = 2,
): string {
  const permissions = role.permissions ?? [];
  if (permissions.length === 0) return "No permissions";
  const preview = permissions.slice(0, previewCount).map(getPermissionLabel);
  const remaining = permissions.length - preview.length;
  return remaining > 0
    ? `${preview.join(", ")} +${remaining} more`
    : preview.join(", ");
}
