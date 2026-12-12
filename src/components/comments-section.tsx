"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { addCommentAction, deleteCommentAction } from "@/app/social/actions";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Comment } from "@/queries/social";
import styles from "./social.module.css";

type CommentsSectionProps = {
  guideId: string;
  slug: string;
  ownerId: string;
  currentUserId: string | null;
  comments: Comment[];
};

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function CommentsSection({
  guideId,
  slug,
  ownerId,
  currentUserId,
  comments,
}: CommentsSectionProps) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // New comments from other readers show up live.
  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    const channel = supabase
      .channel(`comments:${guideId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "waypoint_comments",
          filter: `guide_id=eq.${guideId}`,
        },
        () => router.refresh(),
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [guideId, router]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await addCommentAction(guideId, slug, body);
      if (result.error) {
        setError(result.error);
        return;
      }
      setBody("");
      router.refresh();
    });
  }

  function remove(commentId: string) {
    startTransition(async () => {
      const result = await deleteCommentAction(commentId, slug);
      if (result.error) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <section className={styles.section} aria-labelledby="comments-heading">
      <h2 id="comments-heading" className={styles.heading}>
        Comments ({comments.length})
      </h2>

      {comments.length === 0 ? (
        <p className={styles.muted}>No comments yet.</p>
      ) : (
        <ul className={styles.list}>
          {comments.map((comment) => {
            const canDelete =
              currentUserId !== null &&
              (comment.author.id === currentUserId || ownerId === currentUserId);
            return (
              <li key={comment.id} className={styles.item}>
                <div className={styles.itemMeta}>
                  <span>
                    <Link href={`/u/${comment.author.handle}`}>
                      {comment.author.displayName}
                    </Link>{" "}
                    · {formatDate(comment.createdAt)}
                  </span>
                  {canDelete ? (
                    <button
                      type="button"
                      className={styles.linkButton}
                      onClick={() => remove(comment.id)}
                      disabled={pending}
                    >
                      Delete
                    </button>
                  ) : null}
                </div>
                <p className={styles.itemBody}>{comment.body}</p>
              </li>
            );
          })}
        </ul>
      )}

      {currentUserId ? (
        <form className={styles.form} onSubmit={submit}>
          <textarea
            className={styles.textarea}
            rows={3}
            maxLength={2000}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            placeholder="Add a comment"
            aria-label="Add a comment"
          />
          <div>
            <button
              type="submit"
              className={`${styles.button} ${styles.buttonActive}`}
              disabled={pending || body.trim() === ""}
            >
              Post comment
            </button>
          </div>
          {error ? <p className={styles.error}>{error}</p> : null}
        </form>
      ) : (
        <p className={styles.muted}>
          <Link href={`/sign-in?next=/g/${slug}`}>Sign in</Link> to comment.
        </p>
      )}
    </section>
  );
}
