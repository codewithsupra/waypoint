import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { GuideList } from "@/app/guides/guide-list";
import pageStyles from "@/app/guides/page.module.css";
import { PublicBrowseNav } from "@/components/public-browse-nav";
import { requireAuthor } from "@/lib/auth";
import { resolveCoverPhotoSrcs } from "@/lib/guide-covers";
import { getSavedGuides } from "@/queries/social";
import type { GuideListItem } from "@/types/guide";

export const metadata: Metadata = {
  title: "Saved guides",
  description: "Guides you've saved.",
};

export default async function SavedPage() {
  const user = await requireAuthor();
  const saved = await getSavedGuides(user.id);
  const covers = await resolveCoverPhotoSrcs(saved.map((g) => g.coverPhotoUrl));

  const guides: GuideListItem[] = saved.map((guide) => ({
    ...guide,
    coverPhotoSrc: guide.coverPhotoUrl
      ? (covers.get(guide.coverPhotoUrl) ?? null)
      : null,
  }));

  return (
    <main className={pageStyles.page}>
      <PublicBrowseNav />
      <header className={pageStyles.header}>
        <div>
          <h1 className={pageStyles.title}>Saved guides</h1>
          <p className={pageStyles.lede}>Guides you want to come back to.</p>
        </div>
      </header>

      {guides.length === 0 ? (
        <p className={pageStyles.empty}>
          You haven&apos;t saved anything yet.{" "}
          <Link href="/guides">Browse guides</Link>.
        </p>
      ) : (
        <Suspense fallback={<p className={pageStyles.empty}>Loading…</p>}>
          <GuideList guides={guides} variant="public" />
        </Suspense>
      )}
    </main>
  );
}
