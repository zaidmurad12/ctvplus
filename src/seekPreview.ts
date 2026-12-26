import { useEffect, useRef, useState } from "react";
import { NativeModules } from "react-native";
import type { StreamServer } from "./api";
import { qualityRank } from "./quality";

// Pictures shown over the seek bar while moving through the video (v302) - see SeekPreviewModule.kt.

// How long after playback starts the light file's index is read (about 1 MB, once): the video's own
// first seconds of buffering come first. Seeking before that starts it right away.
const OPEN_DELAY_MS = 8000;
// Reading the index can fail while the video itself is taking the whole connection: tried again a few
// times (v305 - one failure used to mean no pictures for the rest of the film).
const OPEN_TRIES = 4;
const OPEN_RETRY_MS = 6000;

// The lightest mp4 there is, from the same host as the one playing when that has one.
export function previewServerUrl(servers: StreamServer[], playingUrl?: string): string | null {
  const host = (url?: string) => /^https?:\/\/([^/]+)/i.exec(url ?? "")?.[1];
  const light = servers
    .filter((server) => /\.mp4(\?|$)/i.test(server.url) && qualityRank(server.quality) > 0 && qualityRank(server.quality) <= 480)
    .sort(
      (a, b) =>
        qualityRank(a.quality) - qualityRank(b.quality) || Number(host(b.url) === host(playingUrl)) - Number(host(a.url) === host(playingUrl))
    );
  return light[0]?.url ?? null;
}

// The picture for `seconds` (null: not seeking). One request at a time: while one is being made the
// position moves on, and the next asks for wherever it is by then.
export function useSeekPreview(fileUrl: string | null, seconds: number | null, started: boolean): string | null {
  const [uri, setUri] = useState<string | null>(null);
  const openedRef = useRef<string | null>(null);
  const readyRef = useRef(false);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busyRef = useRef(false);
  const wantedRef = useRef<number | null>(null);
  wantedRef.current = seconds;
  const seeking = seconds != null;

  const pump = useRef(() => {});
  pump.current = () => {
    const native = NativeModules.SeekPreview;
    const at = wantedRef.current;
    if (!native?.frame || !readyRef.current || busyRef.current || at == null) return;
    const file = openedRef.current;
    busyRef.current = true;
    native
      .frame(at)
      .catch(() => null)
      .then((result: string | null) => {
        busyRef.current = false;
        if (openedRef.current !== file) return;
        if (result && wantedRef.current != null) setUri(result);
        if (wantedRef.current != null && wantedRef.current !== at) pump.current();
      });
  };

  useEffect(() => {
    const native = NativeModules.SeekPreview;
    if (!native?.open || !fileUrl || !started || openedRef.current === fileUrl) return;
    const open = (triesLeft: number) => {
      native
        .open(fileUrl)
        .catch(() => false)
        .then((ready: boolean) => {
          if (openedRef.current !== fileUrl) return;
          readyRef.current = ready;
          if (ready) pump.current();
          else if (triesLeft > 1) retryRef.current = setTimeout(() => openedRef.current === fileUrl && open(triesLeft - 1), OPEN_RETRY_MS);
        });
    };
    const timer = setTimeout(
      () => {
        openedRef.current = fileUrl;
        open(OPEN_TRIES);
      },
      seeking ? 0 : OPEN_DELAY_MS
    );
    return () => clearTimeout(timer);
  }, [fileUrl, started, seeking]);

  // Another film or episode, or leaving the player: let the index and the pictures go.
  useEffect(
    () => () => {
      if (retryRef.current) clearTimeout(retryRef.current);
      retryRef.current = null;
      if (openedRef.current) NativeModules.SeekPreview?.close?.();
      openedRef.current = null;
      readyRef.current = false;
      busyRef.current = false;
      setUri(null);
    },
    [fileUrl]
  );

  useEffect(() => {
    if (seconds == null) setUri(null);
    else pump.current();
  }, [seconds]);

  return seeking ? uri : null;
}
