import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import styles from "./public-browse-nav.module.css";

export async function PublicBrowseNav() {
  const user = await getSessionUser();

  return (
    <nav className={styles.topNav} aria-label="Browse">
      <Link className={styles.link} href="/guides">
        All guides
      </Link>
      {user ? (
        <>
          <Link className={styles.link} href="/feed">
            Feed
          </Link>
          <Link className={styles.link} href="/saved">
            Saved
          </Link>
        </>
      ) : null}
    </nav>
  );
}
