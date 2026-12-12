"use server";

import { revalidatePath } from "next/cache";
import { requireAuthor } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ensureUserProfile } from "@/queries/users";

export type SocialResult = { error: string | null };

const OK: SocialResult = { error: null };

function fail(message: string): SocialResult {
  return { error: message };
}

export async function setFollowAction(
  followeeId: string,
  follow: boolean,
  handle: string,
): Promise<SocialResult> {
  const user = await requireAuthor();
  if (user.id === followeeId) {
    return fail("You can't follow yourself.");
  }

  await ensureUserProfile(user);
  const supabase = await createSupabaseServerClient();

  const { error } = follow
    ? await supabase
        .from("waypoint_follows")
        .upsert(
          { follower_id: user.id, followee_id: followeeId },
          { onConflict: "follower_id,followee_id", ignoreDuplicates: true },
        )
    : await supabase
        .from("waypoint_follows")
        .delete()
        .eq("follower_id", user.id)
        .eq("followee_id", followeeId);

  if (error) {
    return fail("Could not update follow. Try again.");
  }

  revalidatePath(`/u/${handle}`);
  revalidatePath("/feed");
  return OK;
}

export async function setSavedAction(
  guideId: string,
  saved: boolean,
  slug: string,
): Promise<SocialResult> {
  const user = await requireAuthor();
  await ensureUserProfile(user);
  const supabase = await createSupabaseServerClient();

  const { error } = saved
    ? await supabase
        .from("waypoint_saves")
        .upsert(
          { user_id: user.id, guide_id: guideId },
          { onConflict: "user_id,guide_id", ignoreDuplicates: true },
        )
    : await supabase
        .from("waypoint_saves")
        .delete()
        .eq("user_id", user.id)
        .eq("guide_id", guideId);

  if (error) {
    return fail("Could not update saved guides. Try again.");
  }

  revalidatePath(`/g/${slug}`);
  revalidatePath("/saved");
  return OK;
}

export async function addCommentAction(
  guideId: string,
  slug: string,
  body: string,
): Promise<SocialResult> {
  const user = await requireAuthor();
  const trimmed = body.trim();
  if (trimmed === "") {
    return fail("Write something first.");
  }
  if (trimmed.length > 2000) {
    return fail("Comments are limited to 2000 characters.");
  }

  await ensureUserProfile(user);
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("waypoint_comments")
    .insert({ guide_id: guideId, user_id: user.id, body: trimmed });

  if (error) {
    return fail("Could not post your comment.");
  }

  revalidatePath(`/g/${slug}`);
  return OK;
}

export async function deleteCommentAction(
  commentId: string,
  slug: string,
): Promise<SocialResult> {
  await requireAuthor();
  const supabase = await createSupabaseServerClient();

  // RLS limits this to the comment's author or the guide owner.
  const { error } = await supabase
    .from("waypoint_comments")
    .delete()
    .eq("id", commentId);

  if (error) {
    return fail("Could not delete the comment.");
  }

  revalidatePath(`/g/${slug}`);
  return OK;
}

export async function addCoAuthorAction(
  guideId: string,
  rawHandle: string,
): Promise<SocialResult> {
  const user = await requireAuthor();
  const handle = rawHandle.trim().replace(/^@/, "").toLowerCase();
  if (handle === "") {
    return fail("Enter a handle.");
  }

  const supabase = await createSupabaseServerClient();
  const { data: guide } = await supabase
    .from("waypoint_guides")
    .select("id, user_id")
    .eq("id", guideId)
    .maybeSingle();

  if (!guide || guide.user_id !== user.id) {
    return fail("Only the guide owner can add co-authors.");
  }

  const { data: target } = await supabase
    .from("waypoint_users")
    .select("id")
    .eq("handle", handle)
    .maybeSingle();

  if (!target) {
    return fail(`No author with the handle @${handle}.`);
  }
  if (target.id === user.id) {
    return fail("You already own this guide.");
  }

  const { error } = await supabase
    .from("waypoint_guide_members")
    .upsert(
      { guide_id: guideId, user_id: target.id },
      { onConflict: "guide_id,user_id", ignoreDuplicates: true },
    );

  if (error) {
    return fail("Could not add that co-author.");
  }

  revalidatePath(`/guides/${guideId}`);
  return OK;
}

export async function removeCoAuthorAction(
  guideId: string,
  memberId: string,
): Promise<SocialResult> {
  await requireAuthor();
  const supabase = await createSupabaseServerClient();

  // RLS: owner can remove anyone; a member can remove themself.
  const { error } = await supabase
    .from("waypoint_guide_members")
    .delete()
    .eq("guide_id", guideId)
    .eq("user_id", memberId);

  if (error) {
    return fail("Could not remove that co-author.");
  }

  revalidatePath(`/guides/${guideId}`);
  revalidatePath("/guides");
  return OK;
}
