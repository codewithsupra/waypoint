import type { Metadata } from "next";
import { Suspense } from "react";
import { SignInForm } from "@/app/sign-in/sign-in-form";
import { PublicBrowseNav } from "@/components/public-browse-nav";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to create and edit your travel guides on Waypoint.",
  robots: { index: false, follow: false },
};

export default function SignInPage() {
  return (
    <main className={styles.page}>
      <div className={styles.shell}>
        <PublicBrowseNav />
        <section className={styles.card}>
        <p className={styles.eyebrow}>Author access</p>
        <h1 className={styles.title}>Sign in or create an account</h1>
        <p className={styles.lede}>
          Create guides, follow authors and save guides. Public guides stay open to everyone.
        </p>
        <Suspense fallback={null}>
          <SignInForm />
        </Suspense>
        </section>
      </div>
    </main>
  );
}
