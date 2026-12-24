import type { Episode, Season } from "./api";
import { pickText, type Lang } from "./i18n";

// The next playable episode: the next in its season, else the first playable one of a later season.
export function findNextEpisode(seasons: Season[] | undefined, season: Season, episode: Episode): { episode: Episode; season: Season } | null {
  const list = seasons ?? [];
  const seasonIdx = list.findIndex((sn) => sn.number === season.number);
  const current = list[seasonIdx];
  if (!current) return null;
  const epIdx = current.episodes.findIndex((ep) => ep.id === episode.id);
  const inSeason = epIdx >= 0 ? current.episodes.slice(epIdx + 1).find((ep) => ep.hasPlayableStream) : undefined;
  if (inSeason) return { episode: inSeason, season: current };
  for (const later of list.slice(seasonIdx + 1)) {
    const first = later.episodes.find((ep) => ep.hasPlayableStream);
    if (first) return { episode: first, season: later };
  }
  return null;
}

// What the series page's first button plays: the episode last played (or, once that one is finished,
// the one after it), else the first playable episode of the first real season.
export function episodeToPlay(
  seasons: Season[] | undefined,
  last: { season: number; episode: number } | null,
  lastFinished: boolean
): { episode: Episode; season: Season; resumed: boolean } | null {
  const list = seasons ?? [];
  const lastSeason = last ? list.find((sn) => sn.number === last.season) : undefined;
  const lastEpisode = lastSeason?.episodes.find((ep) => ep.number === last!.episode);
  if (lastSeason && lastEpisode) {
    if (lastFinished) {
      const next = findNextEpisode(list, lastSeason, lastEpisode);
      if (next) return { ...next, resumed: false };
    }
    if (lastEpisode.hasPlayableStream) return { episode: lastEpisode, season: lastSeason, resumed: !lastFinished };
  }
  for (const season of [...list.filter((sn) => sn.number > 0), ...list.filter((sn) => sn.number <= 0)]) {
    const first = season.episodes.find((ep) => ep.hasPlayableStream);
    if (first) return { episode: first, season, resumed: false };
  }
  return null;
}

const GENERIC_EPISODE_TITLE = /^\s*(episode|الحلقة|حلقة)\s*\d*\s*$/i;

// An episode's own name, or nothing when it is only a number ("Episode 3").
export function episodeName(ep: Episode, contentLang: Lang): string {
  const name = pickText(ep.titleAr, ep.titleEn, contentLang)?.trim() ?? "";
  return GENERIC_EPISODE_TITLE.test(name) ? "" : name;
}

// "3. The name", or "Episode 3" when it has none.
export function numberedEpisodeName(ep: Episode, contentLang: Lang, lang: Lang): string {
  const name = episodeName(ep, contentLang);
  return name ? `${ep.number}. ${name}` : `${lang === "ar" ? "الحلقة" : "Episode"} ${ep.number}`;
}

export function watchedCountText(done: number, total: number, lang: Lang): string {
  if (lang !== "ar") return `${done} of ${total} episodes watched`;
  return `شاهدت ${done} من ${total} ${total >= 3 && total <= 10 ? "حلقات" : "حلقة"}`;
}
