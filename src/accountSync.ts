import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import type { Movie } from "./api";
import { fetchViewerData, getViewerAccount, saveViewerData, subscribeViewerAccount, ViewerAccount } from "./viewerAccount";
import { loadWatchProgressMap, replaceWatchProgress, subscribeWatchProgress, type WatchProgressEntry } from "./watchProgress";

// Keeps this TV's lists and the signed-in account (viewerAccount.ts) the same:
//  - signing in (or starting the app signed in): the account's saved lists replace this TV's; an
//    account with nothing saved yet takes this TV's lists instead (a new account keeps what was
//    already watched here);
//  - afterwards every change is saved to the account a few seconds later (and when the app goes
//    to the background);
//  - signing out empties this TV's lists - they belong to the account and stay saved there.
// The account wins on start-up: deleting history on one TV deletes it everywhere.

export interface HistoryEntry {
  movie: Movie;
  watchedAt: number;
}

interface SyncState {
  watchLater: Movie[];
  history: HistoryEntry[];
  watchedEpisodes: string[];
  lastEpisodes: Record<string, string>;
}

interface SyncData {
  v: 1;
  watchLater: Movie[];
  history: HistoryEntry[];
  watchedEpisodes: string[];
  lastEpisodes: Record<string, string>;
  progress: Record<string, WatchProgressEntry>;
}

interface Options {
  // App's own saved lists have been read from this TV's storage.
  ready: boolean;
  state: SyncState;
  apply: (state: SyncState) => void;
}

const SAVE_DELAY_MS = 8000;
const MAX_SYNC_WATCHED_EPISODES = 1000;

// Only what the lists and Library draw - the details page loads the rest by id.
function slim(movie: Movie): Movie {
  const { id, type, titleAr, titleEn, originalTitle, poster, backdrop, logoUrl, titleLogo, year, rating, hasSourceMatch, comingSoon, hasPlayableStream, sourceLinks, playback, playbackSources, imdbId } = movie;
  return { id, type, titleAr, titleEn, originalTitle, poster, backdrop, logoUrl, titleLogo, year, rating, hasSourceMatch, comingSoon, hasPlayableStream, sourceLinks, playback, playbackSources, imdbId };
}

function isSyncData(value: unknown): value is SyncData {
  const d = value as SyncData | null;
  return !!d && d.v === 1 && Array.isArray(d.watchLater) && Array.isArray(d.history);
}

function hasAnything(d: SyncData): boolean {
  return d.watchLater.length > 0 || d.history.length > 0 || d.watchedEpisodes.length > 0 || Object.keys(d.progress ?? {}).length > 0;
}

export function useAccountSync({ ready, state, apply }: Options): ViewerAccount | null {
  const [account, setAccount] = useState<ViewerAccount | null>(null);
  // True once this TV's lists match the account's - only then are changes saved back.
  const [synced, setSynced] = useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const applyRef = useRef(apply);
  applyRef.current = apply;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirty = useRef(false);

  const snapshot = async (): Promise<SyncData> => {
    const s = stateRef.current;
    return {
      v: 1,
      watchLater: s.watchLater.map(slim),
      history: s.history.map((h) => ({ movie: slim(h.movie), watchedAt: h.watchedAt })),
      watchedEpisodes: s.watchedEpisodes.slice(-MAX_SYNC_WATCHED_EPISODES),
      lastEpisodes: s.lastEpisodes,
      progress: { ...(await loadWatchProgressMap()) },
    };
  };

  const saveNow = async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (!dirty.current) return;
    dirty.current = false;
    try {
      await saveViewerData(await snapshot());
    } catch {
      dirty.current = true; // offline or the server asleep - tried again with the next change
    }
  };
  const saveSoon = () => {
    dirty.current = true;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(saveNow, SAVE_DELAY_MS);
  };

  useEffect(() => {
    getViewerAccount().then(setAccount);
    return subscribeViewerAccount((next) => {
      setAccount((prev) => {
        // Signed out: this TV's lists go (they stay saved in the account).
        if (prev && !next) {
          applyRef.current({ watchLater: [], history: [], watchedEpisodes: [], lastEpisodes: {} });
          replaceWatchProgress({});
        }
        return next;
      });
    });
  }, []);

  // Signing in / starting signed in: bring the account's lists here, or send this TV's to an empty one.
  useEffect(() => {
    setSynced(false);
    if (!account || !ready) return;
    let cancelled = false;
    (async () => {
      for (let attempt = 0; attempt < 3 && !cancelled; attempt++) {
        try {
          const remote = await fetchViewerData();
          if (cancelled || !remote) return;
          if (isSyncData(remote.data) && hasAnything(remote.data)) {
            const d = remote.data;
            applyRef.current({ watchLater: d.watchLater, history: d.history, watchedEpisodes: d.watchedEpisodes ?? [], lastEpisodes: d.lastEpisodes ?? {} });
            await replaceWatchProgress(d.progress ?? {});
          } else {
            dirty.current = true;
            await saveNow();
          }
          if (!cancelled) setSynced(true);
          return;
        } catch {
          await new Promise<void>((r) => setTimeout(r, 15000));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account?.token, ready]);

  // Changes after that are saved a few seconds later.
  useEffect(() => {
    if (synced) saveSoon();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.watchLater, state.history, state.watchedEpisodes, state.lastEpisodes]);
  useEffect(() => {
    if (!synced) return;
    const offProgress = subscribeWatchProgress(saveSoon);
    const appState = AppState.addEventListener("change", (s) => {
      if (s !== "active") saveNow();
    });
    return () => {
      offProgress();
      appState.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [synced]);

  return account;
}
