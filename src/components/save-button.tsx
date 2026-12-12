"use client";

import { useState, useTransition } from "react";
import { setSavedAction } from "@/app/social/actions";
import styles from "./social.module.css";

type SaveButtonProps = {
  guideId: string;
  slug: string;
  initialSaved: boolean;
};

export function SaveButton({ guideId, slug, initialSaved }: SaveButtonProps) {
  const [saved, setSaved] = useState(initialSaved);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function toggle() {
    const next = !saved;
    setSaved(next);
    setError(null);
    startTransition(async () => {
      const result = await setSavedAction(guideId, next, slug);
      if (result.error) {
        setSaved(!next);
        setError(result.error);
      }
    });
  }

  return (
    <div>
      <button
        type="button"
        className={`${styles.button} ${saved ? styles.buttonActive : ""}`}
        onClick={toggle}
        disabled={pending}
        aria-pressed={saved}
      >
        {saved ? "Saved" : "Save guide"}
      </button>
      {error ? <p className={styles.error}>{error}</p> : null}
    </div>
  );
}
