import { useEffect, useState } from "react";
import { fetchEntryExtras, type EntryExtras, type StreamServer } from "./api";
import { RETRY_WAITS_MS, wait } from "./subtitleLoader";

// The subtitles, family-viewing scenes and intro marks of the video being played, asked for again when
// they didn't come with it (v307): all three ride on one request to the source, and when that failed the
// film used to play to its end without any of them. Null while there is nothing to add.
export function useSourceExtras(server: StreamServer | undefined): EntryExtras | null {
  const entryId = server?.extrasMissing ? server.entryId : undefined;
  const [found, setFound] = useState<{ entryId: string; extras: EntryExtras } | null>(null);
  useEffect(() => {
    if (!entryId) return;
    let stopped = false;
    (async () => {
      for (let round = 0; !stopped; round++) {
        const extras = await fetchEntryExtras(entryId, round).catch(() => null);
        if (stopped) return;
        if (extras) return setFound({ entryId, extras });
        if (round >= RETRY_WAITS_MS.length) return;
        await wait(RETRY_WAITS_MS[round]);
      }
    })();
    return () => {
      stopped = true;
    };
  }, [entryId]);
  return found && found.entryId === entryId ? found.extras : null;
}
