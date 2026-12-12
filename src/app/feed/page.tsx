import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { GuideList } from "@/app/guides/guide-list";
import pageStyles from "@/app/guides/page.module.css";
import { PublicBrowseNav } from "@/components/public-browse-nav";
import { requireAuthor } from "@/lib/auth";
import { resolveCoverPhotoSrcs } from "@/lib/guide-covers";
import { getFeedForUser } from "@/queries/social";
import type { GuideListItem } from "@/types/guide";

export const metadata: Metadata = {
  title: "Feed",
  description: "New guides from the authors you follow.",
};

export default async function FeedPage() {
  const user = await requireAuthor();
  const items = await getFeedForUser(user.id);
  const covers = await resolveCoverPhotoSrcs(
    items.map(({ guide }) => guide.coverPhotoUrl),
  );

  const guides: GuideListItem[] = items.map(({ guide }) => ({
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
          <h1 className={pageStyles.title}>Your feed</h1>
          <p className={pageStyles.lede}>
            New public guides from authors you follow.
          </p>
        </div>
      </header>

      {guides.length === 0 ? (
        <p className={pageStyles.empty}>
          Nothing here yet. Follow authors from a guide&apos;s byline, or{" "}
          <Link href="/guides">browse all guides</Link>.
        </p>
      ) : (
        <Suspense fallback={<p className={pageStyles.empty}>Loading…</p>}>
          <GuideList guides={guides} variant="public" />
        </Suspense>
      )}
    </main>
  );
}
