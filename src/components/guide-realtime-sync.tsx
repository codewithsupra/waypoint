"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import styles from "./social.module.css";

type GuideRealtimeSyncProps = {
  guideId: string;
  placeIds: string[];
  me: { id: string; name: string };
};

type Collaborator = { id: string; name: string };

/**
 * Live collaboration for the editor: refreshes server data when anyone edits
 * this guide's places or photos, and shows who else has the editor open.
 */
export function GuideRealtimeSync({
  guideId,
  placeIds,
  me,
}: GuideRealtimeSyncProps) {
  const router = useRouter();
  const [others, setOthers] = useState<Collaborator[]>([]);
  const placeIdsRef = useRef(new Set(placeIds));
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    placeIdsRef.current = new Set(placeIds);
  }, [placeIds]);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();

    // Coalesce bursts (e.g. a multi-photo upload) into one refresh.
    function scheduleRefresh() {
      if (refreshTimer.current) {
        clearTimeout(refreshTimer.current);
      }
      refreshTimer.current = setTimeout(() => router.refresh(), 400);
    }

    const channel = supabase
      .channel(`guide:${guideId}`, { config: { presence: { key: me.id } } })
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "waypoint_places",
          filter: `guide_id=eq.${guideId}`,
        },
        scheduleRefresh,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "waypoint_photos" },
        (payload) => {
          const row = (payload.new ?? payload.old) as { place_id?: string };
          if (row.place_id && placeIdsRef.current.has(row.place_id)) {
            scheduleRefresh();
          }
        },
      )
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState<{ name: string }>();
        setOthers(
          Object.entries(state)
            .filter(([key]) => key !== me.id)
            .map(([key, metas]) => ({
              id: key,
              name: metas[0]?.name ?? "Someone",
            })),
        );
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await channel.track({ name: me.name });
        }
      });

    return () => {
      if (refreshTimer.current) {
        clearTimeout(refreshTimer.current);
      }
      void supabase.removeChannel(channel);
    };
  }, [guideId, me.id, me.name, router]);

  return (
    <p className={styles.presence} aria-live="polite">
      <span>
        <span className={styles.dot} aria-hidden="true" />
        Live — changes from co-authors appear automatically.
      </span>
      {others.map((other) => (
        <span key={other.id} className={styles.chip}>
          {other.name} is editing
        </span>
      ))}
    </p>
  );
}
