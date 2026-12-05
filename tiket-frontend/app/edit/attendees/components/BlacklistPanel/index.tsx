
import { useState, useEffect, useMemo } from "react";
import {
  ShieldCheck,
  Search,
  Plus,
  Trash2,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import {
  getBlacklist,
  addBlacklistEntry,
  removeBlacklistEntry,
} from "@/api/commerce";
import type { BlacklistEntry } from "@/types/commerce";
import { getErrorMessage } from "@/lib/errors";
import AddBlacklistModal, {
  type AddBlacklistPayload,
} from "./components/AddBlacklistModal";
import { formatBlockedDate } from "./functions/blacklistHelpers";
import styles from "./BlacklistPanel.module.css";
import responsive from "@/components/ResponsiveTable/ResponsiveTable.module.css";

interface BlacklistPanelProps {
  eventId: string;
}

export default function BlacklistPanel({ eventId }: BlacklistPanelProps) {
  const [entries, setEntries] = useState<BlacklistEntry[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState<string>("");
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (!eventId) return;

    let isCancelled = false;
    getBlacklist(eventId)
      .then((data) => {
        if (!isCancelled) {
          setEntries(Array.isArray(data) ? data : []);
          setIsLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!isCancelled) {
          const msg =
            getErrorMessage(err) || "Failed to load blacklist entries.";
          setError(msg);
          toast.error(msg);
          setIsLoading(false);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [eventId]);

  const handleAddEntry = async (payload: AddBlacklistPayload) => {
    try {
      setIsSubmitting(true);
      const newEntry = await addBlacklistEntry(eventId, {
        pattern: payload.pattern,
        reason: payload.reason,
        scope: payload.scope,
        cancelExistingTickets: payload.cancelExistingTickets,
      });

      setEntries((prev) => [newEntry, ...prev]);
      setIsModalOpen(false);
      toast.success(
        payload.cancelExistingTickets
          ? `Pattern '${payload.pattern}' blocked and existing tickets cancelled.`
          : `Pattern '${payload.pattern}' added to blacklist.`,
      );
    } catch (err: unknown) {
      toast.error(
        getErrorMessage(err) || "Failed to add blacklist entry. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRemoveEntry = async (blacklistId: string, pattern?: string | null) => {
    try {
      setDeletingId(blacklistId);
      await removeBlacklistEntry(eventId, blacklistId);
      setEntries((prev) => prev.filter((item) => item.id !== blacklistId));
      toast.success(
        pattern
          ? `Removed '${pattern}' from blacklist.`
          : "Removed from blacklist.",
      );
    } catch (err: unknown) {
      toast.error(
        getErrorMessage(err) || "Failed to remove blacklist entry.",
      );
    } finally {
      setDeletingId(null);
    }
  };

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((item) => {
      const patternMatch = item.pattern?.toLowerCase().includes(q);
      const reasonMatch = item.reason?.toLowerCase().includes(q);
      const userMatch = item.user?.email.toLowerCase().includes(q);
      return Boolean(patternMatch || reasonMatch || userMatch);
    });
  }, [entries, search]);

  return (
    <div className={styles.container}>
      <div className={styles.controlsBar}>
        <div className={styles.searchWrapper}>
          <Search size={15} className={styles.searchIcon} />
          <input
            type="text"
            className={styles.searchInput}
            placeholder="Search by email or pattern..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <button
          type="button"
          className={styles.addBtn}
          onClick={() => setIsModalOpen(true)}
        >
          <Plus size={16} />
          <span>Add to Blacklist</span>
        </button>
      </div>

      {error && (
        <div className={styles.errorBox}>
          <AlertCircle size={16} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {isLoading ? (
        <div className={styles.loadingList}>
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-12 w-full rounded-md" />
          ))}
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className={styles.emptyState}>
          <ShieldCheck size={32} className={styles.emptyIcon} />
          <h3 className={styles.emptyTitle}>
            {search.trim() ? "No matching entries" : "No Blacklisted Entries"}
          </h3>
          <p className={styles.emptySubtitle}>
            {search.trim()
              ? `Nothing matches "${search}".`
              : "Blocked emails and domains can't register or buy tickets."}
          </p>
          {!search.trim() && (
            <button
              type="button"
              className={styles.emptyAddBtn}
              onClick={() => setIsModalOpen(true)}
            >
              <Plus size={15} />
              <span>Block an Email or Domain</span>
            </button>
          )}
        </div>
      ) : (
        <div className={styles.tableCard}>
          <Table className={responsive.table}>
            <TableHeader className={responsive.head}>
              <TableRow className={styles.headerRow}>
                <TableHead className={styles.tableHead}>Blocked</TableHead>
                <TableHead className={styles.tableHead}>Reason</TableHead>
                <TableHead className={styles.tableHead}>Added</TableHead>
                <TableHead className={styles.tableHeadRight}>Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className={responsive.body}>
              {filteredEntries.map((entry) => {
                const displayPattern =
                  entry.pattern || entry.user?.email || "Unknown pattern";
                const isDeleting = deletingId === entry.id;

                return (
                  <TableRow
                    key={entry.id}
                    className={`${styles.tableRow} ${responsive.row}`}
                  >
                    <TableCell
                      className={`${responsive.cell} ${responsive.cellTitle}`}
                    >
                      <div className={styles.patternCell}>
                        <span className={styles.pattern}>{displayPattern}</span>
                        <span className={styles.scope}>
                          {entry.eventId ? "Event Only" : "Organization"}
                        </span>
                      </div>
                    </TableCell>

                    <TableCell
                      className={`${styles.reasonCell} ${responsive.cell} ${responsive.cellFull}`}
                      data-label="Reason"
                    >
                      <span title={entry.reason || ""}>
                        {entry.reason || "—"}
                      </span>
                    </TableCell>

                    <TableCell
                      className={`${styles.dateCell} ${responsive.cell}`}
                      data-label="Added"
                    >
                      {formatBlockedDate(entry.createdAt)}
                    </TableCell>

                    <TableCell
                      className={`${styles.actionCell} ${responsive.cell} ${responsive.cellAction}`}
                    >
                      <button
                        type="button"
                        className={styles.removeBtn}
                        onClick={() => handleRemoveEntry(entry.id, displayPattern)}
                        disabled={isDeleting}
                        aria-label={`Remove ${displayPattern} from blacklist`}
                      >
                        {isDeleting ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Trash2 size={13} />
                        )}
                        <span>Remove</span>
                      </button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <AddBlacklistModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleAddEntry}
        isSubmitting={isSubmitting}
      />
    </div>
  );
}