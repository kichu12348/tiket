import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Home, LogOut, Plus, Settings, User } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import styles from "./Navbar.module.css";

export default function Navbar({
  isAuthenticated,
  borderBottom,
  onSignOut,
  user,
  noHorizontalPadding = false,
  showCreateEvent = false,
  actions,
}: {
  isAuthenticated?: boolean;
  borderBottom?: boolean;
  onSignOut?: () => void | Promise<void>;
  user?: { name?: string; avatarUrl?: string | null; slug?: string } | null;
  noHorizontalPadding?: boolean;
  /** Shows the "Create Event" button beside the user menu (home only). */
  showCreateEvent?: boolean;
  /** Extra controls rendered before the Create Event button. */
  actions?: ReactNode;
}) {
  const initials = user?.name
    ? user.name
        .split(" ")
        .map((p) => p[0])
        .join("")
        .toUpperCase()
        .slice(0, 2)
    : ":)";

  return (
    <header
      className={`${styles.header} ${borderBottom ? styles.borderBottom : ""} ${noHorizontalPadding ? styles.headerNoPadding : ""}`}
    >
      <Link to="/" className={styles.logo} aria-label="Tiket home">
        <img src="/tiket-logo.png" alt="Tiket" className={styles.logoImg} />
      </Link>

      {isAuthenticated ? (
        <div className={styles.authContainer}>
          {actions}
          {showCreateEvent && (
            <Link to="/create" className={styles.createEventBtn}>
              <Plus size={18} strokeWidth={2.5} />
              <span className={styles.createEventLabel}>Create Event</span>
            </Link>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={styles.avatarBtn}
                aria-label="Account menu"
                data-testid="navbar-account-menu"
              >
                {user?.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.name || "User avatar"}
                    referrerPolicy="no-referrer"
                    className={styles.avatarImg}
                  />
                ) : (
                  <span>{initials}</span>
                )}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className={styles.menu}>
              <DropdownMenuItem asChild className={styles.menuItem}>
                <Link to="/home">
                  <Home size={16} />
                  Home
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild className={styles.menuItem}>
                <Link to="/settings">
                  <Settings size={16} />
                  Settings
                </Link>
              </DropdownMenuItem>
              {user?.slug && (
                <DropdownMenuItem asChild className={styles.menuItem}>
                  <Link to="/usr/$username" params={{ username: user.slug }}>
                    <User size={16} />
                    View profile
                  </Link>
                </DropdownMenuItem>
              )}
              {onSignOut && (
                <>
                  <DropdownMenuSeparator className={styles.menuSeparator} />
                  <DropdownMenuItem
                    className={styles.menuItem}
                    onSelect={() => void onSignOut()}
                  >
                    <LogOut size={16} />
                    Sign out
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ) : (
        <Link to="/signin" className={styles.signInBtn}>
          Sign In
        </Link>
      )}
    </header>
  );
}
