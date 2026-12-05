
import { useState, useEffect, useMemo } from "react";
import type { OperationsAttendee } from "@/types/operations";
import { fetchOperationsAttendees, toggleManualCheckIn } from "@/api/operations";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import Dropdown from "@/components/Dropdown";
import { Skeleton } from "@/components/ui/skeleton";
import { Search, Check, RotateCcw, Loader2, Users } from "lucide-react";
import { toast } from "sonner";
import {
  isCheckedInToday,
  getCheckInCount,
  getTierName,
  filterAttendees,
  type StatusFilterType,
} from "./functions/checkInHelpers";
import styles from "./CheckInFeed.module.css";
import responsive from "@/components/ResponsiveTable/ResponsiveTable.module.css";

const STATUS_OPTIONS: { label: string; value: StatusFilterType }[] = [
  { label: "All", value: "all" },
  { label: "Checked In", value: "checked_in" },
  { label: "Checked In Today", value: "checked_in_today" },
  { label: "Not Checked In", value: "not_checked_in" },
];

export interface CheckInFeedProps {
  eventId: string;
  refreshKey: number;
  onCheckInUpdated?: () => void;
}

export default function CheckInFeed({
  eventId,
  refreshKey,
  onCheckInUpdated,
}: CheckInFeedProps) {
  const [attendees, setAttendees] = useState<OperationsAttendee[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [search, setSearch] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<StatusFilterType>("all");
  const [togglingId, setTogglingId] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    void fetchOperationsAttendees(eventId, { limit: 100 })
      .then((res) => {
        if (isMounted) {
          setAttendees(res.attendees || []);
        }
      })
      .catch(() => {
        if (isMounted) {
          toast.error("Failed to load attendees feed");
        }
      })
      .finally(() => {
        if (isMounted) {
          setIsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [eventId, refreshKey]);

  const handleToggleCheckIn = async (attendee: OperationsAttendee) => {
    const isCurrentlyCheckedInToday = isCheckedInToday(attendee);
    const undoAction = isCurrentlyCheckedInToday;

    setTogglingId(attendee.id);
    try {
      const res = await toggleManualCheckIn(eventId, attendee.id, undoAction);
      toast.success(
        res.message ||
          (undoAction ? "Check-in undone successfully" : "Checked in attendee successfully"),
      );

      // Optimistically update the attendee in local state
      setAttendees((prev) =>
        prev.map((item) => {
          if (item.id === attendee.id) {
            const newCheckedInToday = !undoAction;
            const currentCount = getCheckInCount(item);
            const newCount = undoAction
              ? Math.max(0, currentCount - 1)
              : currentCount + 1;

            return {
              ...item,
              checkedInToday: newCheckedInToday,
              checkInCount: newCount,
              status: newCheckedInToday ? "used" : item.status,
              checkedInAt: newCheckedInToday
                ? new Date().toISOString()
                : null,
            };
          }
          return item;
        }),
      );

      onCheckInUpdated?.();
    } catch (err: unknown) {
      const errorObj = err as {
        response?: { data?: { error?: string } };
        message?: string;
      };
      const errorMsg =
        errorObj.response?.data?.error ||
        errorObj.message ||
        "Failed to update check-in";
      toast.error(errorMsg);
    } finally {
      setTogglingId(null);
    }
  };

  const displayedAttendees = useMemo(() => {
    return filterAttendees(attendees, search, statusFilter);
  }, [attendees, search, statusFilter]);

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h3 className={styles.title}>Attendee Check-In</h3>
        <span className={styles.count}>
          {attendees.length} {attendees.length === 1 ? "attendee" : "attendees"}
        </span>
      </div>

      <div className={styles.controlsRow}>
        <div className={styles.searchWrapper}>
          <Search size={16} className={styles.searchIcon} />
          <Input
            placeholder="Search by name, email, or EXO-... code"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={styles.searchInput}
          />
        </div>

        <div
          className={styles.filterWrapper}
          role="group"
          aria-label="Filter by check-in status"
        >
          <Dropdown<StatusFilterType>
            borderless
            options={STATUS_OPTIONS}
            value={statusFilter}
            onChange={setStatusFilter}
            placeholder="Status"
            btnWidth="100%"
          />
        </div>
      </div>

      <div className={styles.tableWrapper}>
        <Table className={responsive.table}>
          <TableHeader className={responsive.head}>
            <TableRow className={styles.headerRow}>
              <TableHead className={styles.tableHead}>Attendee</TableHead>
              <TableHead className={styles.tableHead}>Ticket</TableHead>
              <TableHead className={styles.tableHead}>Status</TableHead>
              <TableHead className={styles.tableHeadRight}>Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className={responsive.body}>
            {isLoading ? (
              [1, 2, 3, 4, 5].map((i) => (
                <TableRow
                  key={i}
                  className={`${styles.tableRow} ${responsive.row}`}
                >
                  <TableCell
                    className={`${responsive.cell} ${responsive.cellTitle}`}
                  >
                    <Skeleton className="h-4 w-28 mb-1" />
                    <Skeleton className="h-3 w-40" />
                  </TableCell>
                  <TableCell className={responsive.cell}>
                    <Skeleton className="h-5 w-24 rounded-md" />
                  </TableCell>
                  <TableCell className={responsive.cell}>
                    <Skeleton className="h-5 w-24 rounded-md" />
                  </TableCell>
                  <TableCell
                    className={`${styles.actionCell} ${responsive.cell} ${responsive.cellAction}`}
                  >
                    <Skeleton className="h-8 w-20 ml-auto rounded-md" />
                  </TableCell>
                </TableRow>
              ))
            ) : displayedAttendees.length === 0 ? (
              <TableRow className={styles.emptyRow}>
                <TableCell colSpan={4}>
                  <div className={styles.emptyState}>
                    <Users size={28} className={styles.emptyIcon} />
                    <p className={styles.emptyTitle}>No attendees found</p>
                    <p className={styles.emptySubtitle}>
                      {search || statusFilter !== "all"
                        ? "Try clearing your search query or filter"
                        : "No attendees registered for this event yet"}
                    </p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              displayedAttendees.map((attendee) => {
                const todayChecked = isCheckedInToday(attendee);
                const count = getCheckInCount(attendee);
                const tier = getTierName(attendee);
                const isToggling = togglingId === attendee.id;

                return (
                  <TableRow
                    key={attendee.id}
                    className={`${styles.tableRow} ${responsive.row}`}
                  >
                    <TableCell
                      className={`${responsive.cell} ${responsive.cellTitle}`}
                    >
                      <div className={styles.attendeeCell}>
                        <span className={styles.attendeeName}>
                          {attendee.user?.name || "Guest Attendee"}
                        </span>
                        <span className={styles.attendeeEmail}>
                          {attendee.user?.email || "—"}
                        </span>
                      </div>
                    </TableCell>

                    <TableCell
                      className={responsive.cell}
                      data-label="Ticket"
                    >
                      <div className={styles.ticketCell}>
                        <Badge variant="secondary" className={styles.tierBadge}>
                          {tier}
                        </Badge>
                        <span className={styles.ticketCode}>
                          {attendee.qrCode || attendee.id}
                        </span>
                      </div>
                    </TableCell>

                    <TableCell
                      className={responsive.cell}
                      data-label="Status"
                    >
                      {todayChecked ? (
                        <Badge className={styles.statusBadgeSuccess}>
                          <Check size={12} />
                          Checked In Today
                          {count > 1 ? ` (#${count})` : ""}
                        </Badge>
                      ) : count > 0 ? (
                        <Badge className={styles.statusBadgePrior}>
                          Prior Check-In ({count})
                        </Badge>
                      ) : (
                        <Badge className={styles.statusBadgeMuted}>
                          Not Checked In
                        </Badge>
                      )}
                    </TableCell>

                    <TableCell
                      className={`${styles.actionCell} ${responsive.cell} ${responsive.cellAction}`}
                    >
                      {todayChecked ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          className={styles.btnUndo}
                          onClick={() => handleToggleCheckIn(attendee)}
                          disabled={isToggling}
                        >
                          {isToggling ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <RotateCcw size={13} />
                          )}
                          Undo
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          className={styles.btnCheckIn}
                          onClick={() => handleToggleCheckIn(attendee)}
                          disabled={isToggling}
                        >
                          {isToggling ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <Check size={13} />
                          )}
                          Check In
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}