import { episodeName, episodeToPlay, findNextEpisode } from "../src/nextEpisode";
import { clockTimeLong, durationMinutes, durationText, positionText, secondsText } from "../src/playTime";
import type { Episode, Season } from "../src/api";

const ep = (id: string, number: number, playable = true) => ({ id, number, titleAr: `الحلقة ${number}`, titleEn: `Episode ${number}`, hasPlayableStream: playable }) as unknown as Episode;
const season = (number: number, episodes: Episode[]) => ({ id: `s${number}`, number, episodes }) as unknown as Season;
const seasons = [season(0, [ep("x", 1)]), season(1, [ep("a", 1), ep("b", 2)]), season(2, [ep("c", 1, false), ep("d", 2)])];

describe("which episode plays", () => {
  it("moves to the next season, past episodes that can't play", () => {
    expect(findNextEpisode(seasons, seasons[1], seasons[1].episodes[1])?.episode.id).toBe("d");
    expect(findNextEpisode(seasons, seasons[2], seasons[2].episodes[1])).toBeNull();
  });
  it("starts at season one, not the specials", () => {
    expect(episodeToPlay(seasons, null, false)).toMatchObject({ episode: { id: "a" }, resumed: false });
  });
  it("resumes the last one, or the one after it once finished", () => {
    expect(episodeToPlay(seasons, { season: 1, episode: 2 }, false)).toMatchObject({ episode: { id: "b" }, resumed: true });
    expect(episodeToPlay(seasons, { season: 1, episode: 2 }, true)).toMatchObject({ episode: { id: "d" }, resumed: false });
    expect(episodeToPlay(seasons, { season: 2, episode: 2 }, true)).toMatchObject({ episode: { id: "d" }, resumed: false });
  });
  it("ignores a last episode that is gone, and an empty series", () => {
    expect(episodeToPlay(seasons, { season: 9, episode: 1 }, false)?.episode.id).toBe("a");
    expect(episodeToPlay([], null, false)).toBeNull();
  });
  it("drops names that are only a number", () => {
    expect(episodeName(ep("a", 3), "ar")).toBe("");
    expect(episodeName({ ...ep("a", 3), titleAr: "بملء الملعقة" } as Episode, "ar")).toBe("بملء الملعقة");
  });
});

describe("times", () => {
  it("reads and writes runtimes", () => {
    expect(durationMinutes("2h 53m")).toBe(173);
    expect(durationMinutes("47m")).toBe(47);
    expect(durationMinutes("")).toBeNull();
    expect(durationMinutes("soon")).toBeNull();
    expect(durationText("2h 53m", "ar")).toBe("2 س 53 د");
    expect(durationText("2h 0m", "ar")).toBe("2 س");
    expect(durationText("47m", "en")).toBe("47m");
  });
  it("writes positions, clock times and countdowns", () => {
    expect(positionText(2530)).toBe("42:10");
    expect(positionText(3661)).toBe("1:01:01");
    expect(clockTimeLong(new Date(2026, 0, 1, 23, 51), "ar")).toBe("11:51 مساءً");
    expect(clockTimeLong(new Date(2026, 0, 1, 0, 5), "ar")).toBe("12:05 صباحًا");
    expect([1, 2, 8, 20].map((n) => secondsText(n, "ar"))).toEqual(["ثانية", "ثانيتين", "8 ثوانٍ", "20 ثانية"]);
  });
});
