import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { GuideList } from "@/app/guides/guide-list";
import pageStyles from "@/app/guides/page.module.css";
import { FollowButton } from "@/components/follow-button";
import { PublicBrowseNav } from "@/components/public-browse-nav";
import { getSessionUser } from "@/lib/auth";
import { resolveCoverPhotoSrcs } from "@/lib/guide-covers";
import {
  getFollowCounts,
  getProfileByHandle,
  getPublicGuidesByUserId,
  isFollowing,
} from "@/queries/social";
import type { GuideListItem } from "@/types/guide";

type ProfilePageProps = { params: Promise<{ handle: string }> };

export async function generateMetadata({
  params,
}: ProfilePageProps): Promise<Metadata> {
  const { handle } = await params;
  const profile = await getProfileByHandle(handle);
  return { title: profile ? profile.displayName : "Author not found" };
}

export default async function ProfilePage({ params }: ProfilePageProps) {
  const { handle } = await params;
  const profile = await getProfileByHandle(handle);
  if (!profile) {
    notFound();
  }

  const viewer = await getSessionUser();
  const [counts, published, following] = await Promise.all([
    getFollowCounts(profile.id),
    getPublicGuidesByUserId(profile.id),
    viewer && viewer.id !== profile.id
      ? isFollowing(viewer.id, profile.id)
      : Promise.resolve(false),
  ]);
  const covers = await resolveCoverPhotoSrcs(published.map((g) => g.coverPhotoUrl));
  const guides: GuideListItem[] = published.map((guide) => ({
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
          <h1 className={pageStyles.title}>{profile.displayName}</h1>
          <p className={pageStyles.lede}>
            @{profile.handle} · {counts.followers}{" "}
            {counts.followers === 1 ? "follower" : "followers"} ·{" "}
            {counts.following} following
          </p>
        </div>
        {viewer && viewer.id !== profile.id ? (
          <FollowButton
            followeeId={profile.id}
            handle={profile.handle}
            initialFollowing={following}
          />
        ) : null}
      </header>

      {guides.length === 0 ? (
        <p className={pageStyles.empty}>No public guides yet.</p>
      ) : (
        <Suspense fallback={<p className={pageStyles.empty}>Loading…</p>}>
          <GuideList guides={guides} variant="public" />
        </Suspense>
      )}
    </main>
  );
}
