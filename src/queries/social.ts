import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getGuidesByIds } from "@/queries/guides";
import type { Guide } from "@/types/guide";

export type Profile = {
  id: string;
  handle: string;
  displayName: string;
};

export type Comment = {
  id: string;
  guideId: string;
  body: string;
  createdAt: string;
  author: Profile;
};

type ProfileRow = { id: string; handle: string; display_name: string };

function mapProfile(row: ProfileRow): Profile {
  return { id: row.id, handle: row.handle, displayName: row.display_name };
}

// ---------------------------------------------------------------------------
// Profiles
// ---------------------------------------------------------------------------

export async function getProfileByHandle(
  handle: string,
): Promise<Profile | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("waypoint_users")
    .select("id, handle, display_name")
    .eq("handle", handle)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data ? mapProfile(data) : null;
}

export async function getProfilesByIds(
  ids: string[],
): Promise<Map<string, Profile>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) {
    return new Map();
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("waypoint_users")
    .select("id, handle, display_name")
    .in("id", unique);

  if (error) {
    throw error;
  }

  return new Map((data ?? []).map((row) => [row.id, mapProfile(row)]));
}

// ---------------------------------------------------------------------------
// Following + feed
// ---------------------------------------------------------------------------

export async function isFollowing(
  followerId: string,
  followeeId: string,
): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("waypoint_follows")
    .select("followee_id")
    .eq("follower_id", followerId)
    .eq("followee_id", followeeId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return Boolean(data);
}

export async function getFollowCounts(
  userId: string,
): Promise<{ followers: number; following: number }> {
  const supabase = await createSupabaseServerClient();
  const [followers, following] = await Promise.all([
    supabase
      .from("waypoint_follows")
      .select("follower_id", { count: "exact", head: true })
      .eq("followee_id", userId),
    supabase
      .from("waypoint_follows")
      .select("followee_id", { count: "exact", head: true })
      .eq("follower_id", userId),
  ]);

  if (followers.error) {
    throw followers.error;
  }
  if (following.error) {
    throw following.error;
  }

  return { followers: followers.count ?? 0, following: following.count ?? 0 };
}

export async function getFollowingIds(userId: string): Promise<string[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("waypoint_follows")
    .select("followee_id")
    .eq("follower_id", userId);

  if (error) {
    throw error;
  }

  return (data ?? []).map((row) => row.followee_id);
}

export type FeedItem = { guide: Guide; author: Profile | null };

/** Public guides from people the user follows, newest first. */
export async function getFeedForUser(
  userId: string,
  limit = 40,
): Promise<FeedItem[]> {
  const followingIds = await getFollowingIds(userId);
  if (followingIds.length === 0) {
    return [];
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("waypoint_guides")
    .select("id")
    .in("user_id", followingIds)
    .eq("is_public", true)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    throw error;
  }

  const ids = (data ?? []).map((row) => row.id);
  const guides = await getGuidesByIds(ids);
  const byId = new Map(guides.map((guide) => [guide.id, guide]));
  const ordered = ids.map((id) => byId.get(id)).filter((g): g is Guide => !!g);
  const profiles = await getProfilesByIds(ordered.map((g) => g.userId));

  return ordered.map((guide) => ({
    guide,
    author: profiles.get(guide.userId) ?? null,
  }));
}

export async function getPublicGuidesByUserId(userId: string): Promise<Guide[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("waypoint_guides")
    .select("id")
    .eq("user_id", userId)
    .eq("is_public", true)
    .order("created_at", { ascending: false });

  if (error) {
    throw error;
  }

  const ids = (data ?? []).map((row) => row.id);
  const guides = await getGuidesByIds(ids);
  const byId = new Map(guides.map((guide) => [guide.id, guide]));
  return ids.map((id) => byId.get(id)).filter((g): g is Guide => !!g);
}

// ---------------------------------------------------------------------------
// Saves
// ---------------------------------------------------------------------------

export async function isGuideSaved(
  userId: string,
  guideId: string,
): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("waypoint_saves")
    .select("guide_id")
    .eq("user_id", userId)
    .eq("guide_id", guideId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return Boolean(data);
}

export async function getSavedGuides(userId: string): Promise<Guide[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("waypoint_saves")
    .select("guide_id")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) {
    throw error;
  }

  const ids = (data ?? []).map((row) => row.guide_id);
  const guides = await getGuidesByIds(ids);
  const byId = new Map(guides.map((guide) => [guide.id, guide]));
  return ids.map((id) => byId.get(id)).filter((g): g is Guide => !!g);
}

// ---------------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------------

export async function getCommentsByGuideId(guideId: string): Promise<Comment[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("waypoint_comments")
    .select("id, guide_id, user_id, body, created_at")
    .eq("guide_id", guideId)
    .order("created_at", { ascending: true });

  if (error) {
    throw error;
  }

  const rows = data ?? [];
  const profiles = await getProfilesByIds(rows.map((row) => row.user_id));

  return rows.flatMap((row) => {
    const author = profiles.get(row.user_id);
    return author
      ? [
          {
            id: row.id,
            guideId: row.guide_id,
            body: row.body,
            createdAt: row.created_at,
            author,
          },
        ]
      : [];
  });
}

// ---------------------------------------------------------------------------
// Co-authors
// ---------------------------------------------------------------------------

export async function getGuideMembers(guideId: string): Promise<Profile[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("waypoint_guide_members")
    .select("user_id")
    .eq("guide_id", guideId);

  if (error) {
    throw error;
  }

  const profiles = await getProfilesByIds((data ?? []).map((row) => row.user_id));
  return [...profiles.values()];
}
