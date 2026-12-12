import { getRouteApi } from "@tanstack/react-router";
import styles from "./LandingPage.module.css";
import Navbar from "@/components/Navbar";
import AsciiBackground from "@/components/AsciiBackground";
import LandingHero from "@/components/LandingHero";
import { useCurrentUser } from "@/hooks/useCurrentUser";

const routeApi = getRouteApi("/");

export default function LandingPage() {
  const context = routeApi.useRouteContext();
  const token = context?.token;
  const currentUser = useCurrentUser(Boolean(token));

  return (
    <>
      <AsciiBackground />
      <div className={styles.container}>
        <Navbar
          isAuthenticated={!!token}
          user={currentUser}
          noHorizontalPadding
        />
        <main className={styles.mainContent}>
          <LandingHero isAuthenticated={!!token} />
        </main>
      </div>
    </>
  );
}
