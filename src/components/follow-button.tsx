"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setFollowAction } from "@/app/social/actions";
import styles from "./social.module.css";

type FollowButtonProps = {
  followeeId: string;
  handle: string;
  initialFollowing: boolean;
};

export function FollowButton({
  followeeId,
  handle,
  initialFollowing,
}: FollowButtonProps) {
  const router = useRouter();
  const [following, setFollowing] = useState(initialFollowing);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function toggle() {
    const next = !following;
    setFollowing(next);
    setError(null);
    startTransition(async () => {
      const result = await setFollowAction(followeeId, next, handle);
      if (result.error) {
        setFollowing(!next);
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div>
      <button
        type="button"
        className={`${styles.button} ${following ? styles.buttonActive : ""}`}
        onClick={toggle}
        disabled={pending}
        aria-pressed={following}
      >
        {following ? "Following" : "Follow"}
      </button>
      {error ? <p className={styles.error}>{error}</p> : null}
    </div>
  );
}
