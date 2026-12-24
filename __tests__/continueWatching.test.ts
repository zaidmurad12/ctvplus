import { buildContinueItems, continueLeft, continueWhere } from "../src/continueWatching";
import type { Movie } from "../src/api";

const film = (id: string) => ({ id, type: "movie", titleAr: id, titleEn: id, servers: [] }) as unknown as Movie;
const series = (id: string) => ({ ...film(id), type: "series" }) as Movie;
const at = (positionSeconds: number, durationSeconds: number, extra = {}) => ({ positionSeconds, durationSeconds, updatedAt: 1, ...extra });

describe("continue watching", () => {
  it("keeps the history's order and leaves out films with no saved position", () => {
    const items = buildContinueItems([film("a"), film("done"), series("s")], { a: at(600, 6000), "series:s": at(600, 2400, { season: 2, episode: 3 }) }, {});
    expect(items.map((i) => i.movie.id)).toEqual(["a", "s"]);
    expect(items[0].fraction).toBeCloseTo(0.1);
    expect(continueWhere(items[0], "ar")).toBeNull();
    expect(continueLeft(items[0], "ar")).toBe("بقي 1 س 30 د");
    expect(continueWhere(items[1], "ar")).toBe("الموسم 2، الحلقة 3");
    expect(continueLeft(items[1], "ar")).toBe("بقي 30 د");
  });
  it("shows a series known only by its last episode, without a bar", () => {
    const [item] = buildContinueItems([series("s")], {}, { s: "1:4" });
    expect(item.fraction).toBeNull();
    expect(continueWhere(item, "en")).toBe("Season 1, Episode 4");
    expect(continueLeft(item, "en")).toBeNull();
  });
  it("marks a finished episode as watched and respects the limit", () => {
    const [item] = buildContinueItems([series("s")], { "series:s": at(2400, 2400, { season: 1, episode: 1 }) }, {});
    expect(continueLeft(item, "ar")).toBe("شوهدت");
    expect(buildContinueItems([series("a"), series("b")], {}, { a: "1:1", b: "1:1" }, 1)).toHaveLength(1);
  });
});
