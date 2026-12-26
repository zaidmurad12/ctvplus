import AsyncStorage from "@react-native-async-storage/async-storage";
import { fetchEpisodePlayback, fetchMovies, searchMovies, setAvailableOnly } from "../src/api";

const movie = (id: string) => ({ id, title: id, genres: [], hasPlayableStream: true, artwork: {} });
const row = { id: "row", kind: "CUSTOM", titleAr: "صف", titleEn: "Row", items: [{ ...movie("m9"), type: "movie" }], hasMore: false };
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ success: true, data }) });
const notFound = { ok: false, status: 404, json: async () => ({ success: false }) };
const raw = (data: unknown) => ({ ok: true, status: 200, json: async () => data });

let respond: (url: string) => unknown;
beforeEach(async () => {
  await (AsyncStorage as any).clear();
  setAvailableOnly(false);
  (globalThis as any).fetch = jest.fn(async (url: string) => respond(url));
});
const healthy = (url: string) => (url.includes("/home/sections") ? ok([row]) : url.includes("comingSoon") ? ok([]) : ok([movie("m1")]));

test("a failed rows request keeps the admin's rows instead of the default ones", async () => {
  respond = healthy;
  expect((await fetchMovies()).categories.map((c) => c.id)).toEqual(["row"]);
  respond = (url) => (url.includes("/home/sections") ? notFound : healthy(url));
  expect((await fetchMovies()).categories.map((c) => c.id)).toEqual(["row"]);
});

test("the admin's Top 10 replaces the automatic one, in its own place, and can be hidden", async () => {
  const ten = Array.from({ length: 10 }, (_, i) => ({ ...movie(`p${i}`), artwork: { poster: "https://p/1.jpg" } }));
  const withRows = (rows: unknown[]) => (url: string) => (url.includes("/home/sections") ? ok(rows) : url.includes("comingSoon") ? ok([]) : ok(ten));
  const mine = { ...row, id: "s10", titleAr: "أفضل 10", topTen: true, items: ten.slice(0, 3).map((m) => ({ ...m, type: "movie" })) };
  respond = withRows([row, row]);
  expect((await fetchMovies()).categories.map((c) => c.id)).toEqual(["row", "top-ten", "row"]);
  respond = withRows([mine, row]);
  const home = await fetchMovies();
  expect(home.categories.map((c) => c.id)).toEqual(["top-ten", "row"]);
  expect(home.categories[0].titleAr).toBe("أفضل 10");
  respond = withRows([{ ...mine, items: [] }, row]);
  expect((await fetchMovies()).categories.map((c) => c.id)).toEqual(["row"]);
});

test("Home fails when the server answers nothing, even with a saved copy", async () => {
  respond = healthy;
  await fetchMovies();
  respond = () => notFound;
  await expect(fetchMovies()).rejects.toThrow("server unreachable");
  expect((await fetchMovies("cache")).categories.map((c) => c.id)).toEqual(["row"]);
});

test("an episode plays when only its info (subtitles) request fails", async () => {
  jest.useFakeTimers();
  respond = (url) => {
    if (url.includes("allVideoInfo")) return { ok: false, status: 400 };
    return raw([{ resolution: "1080p", videoUrl: "https://v/1.mp4" }]);
  };
  const result = fetchEpisodePlayback("e1", undefined, "cee:5");
  await jest.advanceTimersByTimeAsync(5000);
  expect((await result).servers.map((s) => s.url)).toEqual(["https://v/1.mp4"]);
  jest.useRealTimers();
});

test("search shows the catalog's results while the sources are slow", async () => {
  jest.useFakeTimers();
  respond = (url) => (url.includes("AdvancedSearch") ? new Promise(() => {}) : ok([{ id: "s1", title: "Film", type: "movie" }]));
  const early = jest.fn();
  searchMovies("film", early).catch(() => {});
  await jest.advanceTimersByTimeAsync(1300);
  expect(early).toHaveBeenCalledTimes(1);
  expect(early.mock.calls[0][0][0].id).toBe("s1");
  jest.useRealTimers();
});
