import type { Movie } from "./api";
import type { Lang } from "./i18n";
import type { WatchProgressEntry } from "./watchProgress";

// "Continue watching": what was started, how far it got and what's left. Shared by the Library and by
// Home's first row, so both always list the same titles in the same order.
export interface ContinueItem {
  movie: Movie;
  fraction: number | null;
  remainingMin: number | null;
  season?: number;
  episode?: number;
}

export function buildContinueItems(
  history: Movie[],
  progress: Record<string, WatchProgressEntry>,
  lastEpisodes: Record<string, string>,
  max = 20
): ContinueItem[] {
  const out: ContinueItem[] = [];
  for (const movie of history) {
    if (movie.type === "series") {
      const p = progress[`series:${movie.id}`];
      const last = lastEpisodes[movie.id];
      if (!p && !last) continue;
      const [seasonFromLast, episodeFromLast] = (last ?? "").split(":").map((n) => Number(n));
      const known = !!p && p.durationSeconds > 0;
      out.push({
        movie,
        fraction: known ? Math.min(1, p.positionSeconds / p.durationSeconds) : null,
        remainingMin: known ? Math.max(1, Math.round((p.durationSeconds - p.positionSeconds) / 60)) : null,
        season: p?.season ?? (Number.isFinite(seasonFromLast) ? seasonFromLast : undefined),
        episode: p?.episode ?? (Number.isFinite(episodeFromLast) ? episodeFromLast : undefined),
      });
    } else {
      const p = progress[movie.id];
      if (!p || !(p.durationSeconds > 0)) continue;
      out.push({
        movie,
        fraction: Math.min(1, p.positionSeconds / p.durationSeconds),
        remainingMin: Math.max(1, Math.round((p.durationSeconds - p.positionSeconds) / 60)),
      });
    }
    if (out.length >= max) break;
  }
  return out;
}

export function continueWhere(item: ContinueItem, lang: Lang): string | null {
  if (item.season == null || item.episode == null) return null;
  return lang === "ar" ? `الموسم ${item.season}، الحلقة ${item.episode}` : `Season ${item.season}, Episode ${item.episode}`;
}

export function continueLeft(item: ContinueItem, lang: Lang): string | null {
  const ar = lang === "ar";
  if (item.fraction != null && item.fraction >= 0.98) return ar ? "شوهدت" : "Watched";
  if (item.remainingMin == null) return null;
  const hours = Math.floor(item.remainingMin / 60);
  const minutes = item.remainingMin % 60;
  if (hours === 0) return ar ? `بقي ${minutes} د` : `${minutes} min left`;
  if (minutes === 0) return ar ? `بقي ${hours} س` : `${hours} h left`;
  return ar ? `بقي ${hours} س ${minutes} د` : `${hours} h ${minutes} min left`;
}
