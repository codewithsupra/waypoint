"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addCoAuthorAction, removeCoAuthorAction } from "@/app/social/actions";
import type { Profile } from "@/queries/social";
import styles from "./social.module.css";

type CoAuthorsPanelProps = {
  guideId: string;
  members: Profile[];
  canManage: boolean;
  currentUserId: string;
};

export function CoAuthorsPanel({
  guideId,
  members,
  canManage,
  currentUserId,
}: CoAuthorsPanelProps) {
  const router = useRouter();
  const [handle, setHandle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function add(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await addCoAuthorAction(guideId, handle);
      if (result.error) {
        setError(result.error);
        return;
      }
      setHandle("");
      router.refresh();
    });
  }

  function remove(memberId: string) {
    setError(null);
    startTransition(async () => {
      const result = await removeCoAuthorAction(guideId, memberId);
      if (result.error) {
        setError(result.error);
        return;
      }
      router.refresh();
      if (memberId === currentUserId) {
        router.push("/guides");
      }
    });
  }

  return (
    <section className={styles.section} aria-labelledby="coauthors-heading">
      <h2 id="coauthors-heading" className={styles.heading}>
        Co-authors
      </h2>
      <p className={styles.muted}>
        Co-authors can add, edit and remove places and photos. Only the owner
        can publish, rename or change the cover.
      </p>

      {members.length === 0 ? (
        <p className={styles.muted}>No co-authors yet.</p>
      ) : (
        <ul className={styles.list}>
          {members.map((member) => (
            <li key={member.id} className={styles.item}>
              <div className={styles.itemMeta}>
                <span>
                  {member.displayName} (@{member.handle})
                </span>
                {canManage || member.id === currentUserId ? (
                  <button
                    type="button"
                    className={styles.linkButton}
                    onClick={() => remove(member.id)}
                    disabled={pending}
                  >
                    {member.id === currentUserId ? "Leave guide" : "Remove"}
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      {canManage ? (
        <form className={styles.form} onSubmit={add}>
          <div className={styles.formRow}>
            <input
              className={styles.input}
              value={handle}
              onChange={(event) => setHandle(event.target.value)}
              placeholder="Author handle, e.g. maria"
              aria-label="Co-author handle"
            />
            <button
              type="submit"
              className={`${styles.button} ${styles.buttonActive}`}
              disabled={pending || handle.trim() === ""}
            >
              Add co-author
            </button>
          </div>
          {error ? <p className={styles.error}>{error}</p> : null}
        </form>
      ) : error ? (
        <p className={styles.error}>{error}</p>
      ) : null}
    </section>
  );
}
