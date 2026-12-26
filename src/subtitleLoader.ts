import { parseVtt, type SubtitleCue } from "./vtt";
import { decodeSubtitleBytes } from "./subtitleEncoding";
import { subtitleTracksInOrder, type SubtitleLanguage } from "./subtitleSettings";
import type { SubtitleTrack } from "./api";

// Getting a title's subtitle on screen, however many tries it takes (v307). A source lists each
// language as several files, and both sources carry the same ones on different hosts - but one failed
// download of one file used to leave the whole film without subtitles.

const FILE_TIMEOUT_MS = 15000;
// Between rounds. The last wait repeats nothing: after it the loader gives up.
export const RETRY_WAITS_MS = [1500, 4000, 10000, 20000, 40000, 60000];
// After this many failed rounds the other language stands in, while the chosen one is still tried.
const STAND_IN_ROUND = 2;

export const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function fetchCues(url: string): Promise<SubtitleCue[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FILE_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    // Raw bytes, not res.text(): some files are Windows-1256, which decodeSubtitleBytes detects.
    return parseVtt(decodeSubtitleBytes(await res.arrayBuffer()));
  } finally {
    clearTimeout(timer);
  }
}

// The first file of the list that downloads and really holds lines.
async function firstReadable(tracks: SubtitleTrack[], stopped: () => boolean): Promise<SubtitleCue[] | null> {
  for (const track of tracks) {
    if (stopped()) return null;
    try {
      const cues = await fetchCues(track.url);
      if (cues.length) return cues;
    } catch {
      // The next file, then the next round.
    }
  }
  return null;
}

interface Options {
  tracks: SubtitleTrack[];
  language: SubtitleLanguage | undefined;
  // Asks the sources for the title's files again (fresh links, the other source's host).
  refresh: (round: number) => Promise<SubtitleTrack[]>;
  onCues: (cues: SubtitleCue[]) => void;
  stopped: () => boolean;
}

export async function loadSubtitleCues({ tracks, language, refresh, onCues, stopped }: Options): Promise<void> {
  let list = tracks;
  let standingIn = false;
  for (let round = 0; ; round++) {
    const { chosen, others } = subtitleTracksInOrder(list, language);
    const cues = await firstReadable(chosen, stopped);
    if (stopped()) return;
    if (cues) return onCues(cues);
    if (!standingIn && round >= STAND_IN_ROUND) {
      const other = await firstReadable(others, stopped);
      if (stopped()) return;
      if (other) {
        standingIn = true;
        onCues(other);
      }
    }
    if (round >= RETRY_WAITS_MS.length) return;
    await wait(RETRY_WAITS_MS[round]);
    if (stopped()) return;
    const fresh = await refresh(round).catch(() => []);
    if (stopped()) return;
    if (fresh.length) list = fresh;
  }
}
