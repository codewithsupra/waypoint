import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GuideCoverImage } from "@/app/g/[slug]/guide-cover-image";
import { GuideViewer } from "@/components/guide-viewer";
import { PublicBrowseNav } from "@/components/public-browse-nav";
import { getSessionUser } from "@/lib/auth";
import { resolveCoverPhotoSrc } from "@/lib/guide-covers";
import { enrichPlacesWithAddresses } from "@/lib/resolve-place-address";
import { SITE_NAME } from "@/lib/site";
import { getGuideBySlug } from "@/queries/guides";
import { getSignedPhotosGroupedByPlaceIds } from "@/queries/photos";
import { getPlacesByGuideId } from "@/queries/places";
import {
  getCommentsByGuideId,
  getGuideMembers,
  getProfilesByIds,
  isGuideSaved,
} from "@/queries/social";
import { CommentsSection } from "@/components/comments-section";
import { SaveButton } from "@/components/save-button";
import styles from "./page.module.css";

type PublicGuidePageProps = {
  params: Promise<{
    slug: string;
  }>;
};

export async function generateMetadata({
  params,
}: PublicGuidePageProps): Promise<Metadata> {
  const { slug } = await params;
  const guide = await getGuideBySlug(slug);

  if (!guide) {
    return { title: "Guide not found" };
  }

  const description =
    guide.description ?? `A curated travel guide on ${SITE_NAME}.`;
  const coverPhotoSrc = await resolveCoverPhotoSrc(guide.coverPhotoUrl);
  const images = coverPhotoSrc
    ? [{ url: coverPhotoSrc, alt: guide.title }]
    : undefined;

  return {
    title: guide.title,
    description,
    robots: guide.isPublic ? undefined : { index: false, follow: false },
    openGraph: {
      title: guide.title,
      description,
      type: "article",
      images,
    },
    twitter: {
      card: "summary_large_image",
      title: guide.title,
      description,
      images: coverPhotoSrc ? [coverPhotoSrc] : undefined,
    },
  };
}

export default async function PublicGuidePage({ params }: PublicGuidePageProps) {
  const { slug } = await params;
  const [guide, user] = await Promise.all([getGuideBySlug(slug), getSessionUser()]);

  if (!guide) {
    notFound();
  }

  const isOwnerPreview = !guide.isPublic && user?.id === guide.userId;

  const places = await enrichPlacesWithAddresses(
    await getPlacesByGuideId(guide.id),
  );
  const photosByPlaceId = places.length
    ? await getSignedPhotosGroupedByPlaceIds(places.map((place) => place.id))
    : new Map();

  const placesWithPhotos = places.map((place) => ({
    id: place.id,
    name: place.name,
    address: place.address,
    category: place.category,
    location: place.location,
    photos: photosByPlaceId.get(place.id) ?? [],
  }));

  const coverPhotoSrc = await resolveCoverPhotoSrc(guide.coverPhotoUrl);

  const [owners, members, comments, saved] = await Promise.all([
    getProfilesByIds([guide.userId]),
    getGuideMembers(guide.id),
    getCommentsByGuideId(guide.id),
    user ? isGuideSaved(user.id, guide.id) : Promise.resolve(false),
  ]);
  const owner = owners.get(guide.userId);
  const authors = [...(owner ? [owner] : []), ...members];

  return (
    <main className={styles.page}>
      <PublicBrowseNav />

      {isOwnerPreview ? (
        <div className={styles.previewBanner}>
          <p className={styles.previewCopy}>
            This guide is private. Only you can see this preview.
          </p>
          <Link className={styles.previewLink} href={`/guides/${guide.id}`}>
            Edit guide
          </Link>
        </div>
      ) : null}

      {coverPhotoSrc && guide.coverPhotoUrl ? (
        <GuideCoverImage
          coverPhotoUrl={guide.coverPhotoUrl}
          src={coverPhotoSrc}
        />
      ) : null}

      <header className={styles.header}>
        <h1 className={styles.title}>{guide.title}</h1>
        {guide.description ? (
          <p className={styles.description}>{guide.description}</p>
        ) : null}
        {authors.length > 0 ? (
          <p className={styles.byline}>
            By{" "}
            {authors.map((author, index) => (
              <span key={author.id}>
                {index > 0 ? (index === authors.length - 1 ? " & " : ", ") : ""}
                <Link href={`/u/${author.handle}`}>{author.displayName}</Link>
              </span>
            ))}
          </p>
        ) : null}
        {user ? (
          <div className={styles.actions}>
            <SaveButton guideId={guide.id} slug={guide.slug} initialSaved={saved} />
          </div>
        ) : (
          <p className={styles.byline}>
            <Link href={`/sign-in?next=/g/${guide.slug}`}>Sign in</Link> to save
            this guide.
          </p>
        )}
      </header>

      <GuideViewer places={placesWithPhotos} />

      {guide.isPublic ? (
        <CommentsSection
          guideId={guide.id}
          slug={guide.slug}
          ownerId={guide.userId}
          currentUserId={user?.id ?? null}
          comments={comments}
        />
      ) : null}
    </main>
  );
}
