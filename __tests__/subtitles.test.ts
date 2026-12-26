import { loadSubtitleCues } from "../src/subtitleLoader";
import { subtitleTracksInOrder } from "../src/subtitleSettings";
import { durationText } from "../src/playTime";
import { ageLimitText, airDateParts } from "../src/i18n";
import { fetchEntryExtras, fetchEpisodePlayback } from "../src/api";

const track = (language: string, url: string) => ({ language, url, defaultOffsetMs: 0, defaultSpeed: 1 });
const file = (text: string) => ({ ok: true, status: 200, arrayBuffer: async () => new (globalThis as any).TextEncoder().encode(`1\n00:00:01,000 --> 00:00:02,000\n${text}\n`).buffer });
const fetchMock = jest.fn();
const down = async () => {
  throw new Error("Network request failed");
};

beforeEach(() => {
  jest.useFakeTimers();
  fetchMock.mockReset();
  (globalThis as any).fetch = fetchMock;
});
afterEach(() => jest.useRealTimers());

const run = async (tracks: any[], refresh = async () => [] as any[]) => {
  const shown: string[] = [];
  const done = loadSubtitleCues({ tracks, language: "ar", refresh, onCues: (c) => shown.push(c[0].text), stopped: () => false });
  await jest.advanceTimersByTimeAsync(600000);
  await done;
  return shown;
};

test("a language's files come before the other language's", () => {
  const list = [track("english", "e1"), track("arabic", "a1"), track("arabic", "a2")];
  const { chosen, others } = subtitleTracksInOrder(list, "ar");
  expect([chosen.map((t) => t.url), others.map((t) => t.url)]).toEqual([["a1", "a2"], ["e1"]]);
});

test("one file that fails: the language's second file is used at once", async () => {
  fetchMock.mockImplementation(async (url: string) => (url === "a1" ? down() : file("سطر")));
  expect(await run([track("arabic", "a1"), track("arabic", "a2"), track("english", "e1")])).toEqual(["سطر"]);
  expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(["a1", "a2"]);
});

test("a dead host: the refreshed links are used", async () => {
  fetchMock.mockImplementation(async (url: string) => (url === "fresh" ? file("سطر") : down()));
  const refresh = jest.fn(async () => [track("arabic", "fresh")]);
  expect(await run([track("arabic", "a1")], refresh)).toEqual(["سطر"]);
  expect(refresh).toHaveBeenCalledTimes(1);
});

test("the other language stands in until the chosen one arrives", async () => {
  let tries = 0;
  fetchMock.mockImplementation(async (url: string) => (url === "e1" ? file("line") : ++tries > 4 ? file("سطر") : down()));
  expect(await run([track("arabic", "a1"), track("english", "e1")])).toEqual(["line", "سطر"]);
});

test("nothing ever works: it stops", async () => {
  fetchMock.mockImplementation(down);
  expect(await run([track("arabic", "a1")])).toEqual([]);
  expect(jest.getTimerCount()).toBe(0);
});

const info = { nb: "7", translations: [{ name: "arabic", file: "a1" }], parent_skipping: "1", skippingDurations: { start: ["10"], end: ["20"] } };
const json = (value: unknown) => ({ ok: true, status: 200, json: async () => value });

test("Cinemana's details fail: CEE's are used, with the family scenes", async () => {
  fetchMock.mockImplementation(async (url: string) => {
    if (url.includes("transcoddedFiles")) return json([{ resolution: "1080p", videoUrl: "v" }]);
    return url.includes("cee.buzz") ? json(info) : down();
  });
  const answer = fetchEpisodePlayback("x", "cinemana:7");
  await jest.advanceTimersByTimeAsync(5000);
  const { servers, subtitles } = await answer;
  expect(subtitles.map((t) => t.url)).toEqual(["a1"]);
  expect(servers[0].skips?.scenes).toEqual([{ start: 10, end: 20 }]);
  expect(servers[0].extrasMissing).toBeUndefined();
});

test("both sources' details fail: the video still starts, marked to be asked again", async () => {
  fetchMock.mockImplementation(async (url: string) => (url.includes("transcoddedFiles") ? json([{ resolution: "1080p", videoUrl: "v" }]) : down()));
  const answer = fetchEpisodePlayback("x", undefined, "cee:7");
  await jest.advanceTimersByTimeAsync(30000);
  const { servers, subtitles } = await answer;
  expect(servers[0]).toMatchObject({ url: "v", entryId: "7", extrasMissing: true });
  expect(subtitles).toEqual([]);
  fetchMock.mockImplementation(async () => json(info));
  expect((await fetchEntryExtras("7", 0))?.skips?.scenes).toEqual([{ start: 10, end: 20 }]);
});

test("durations and coming dates", () => {
  expect([durationText("2h 2m", "ar"), durationText("47m", "ar"), durationText("1h 0m", "en"), durationText(undefined, "ar")]).toEqual(["2:02", "47 د", "1:00", undefined]);
  const now = new Date(2026, 11, 26, 15);
  expect(airDateParts("2026-12-28T00:00:00.000Z", "ar", now)).toEqual({ day: 28, month: "ديسمبر", weekday: "الاثنين", away: "بعد يومين" });
  expect(airDateParts("2026-12-27", "ar", now)?.away).toBe("غدًا");
  expect(airDateParts("2027-01-02", "en", now)).toEqual({ day: 2, month: "January", weekday: "Saturday", away: "In 7 days" });
  expect(airDateParts("2026-12-20", "ar", now)).toBeNull();
});

test("age limits in one word", () => {
  expect(["PG-13", "TV-MA", "tv-g", "16", "PG"].map((c) => ageLimitText(c, "ar"))).toEqual(["\u200E+13", "\u200E+17", "للجميع", "\u200E+16", "PG"]);
  expect(ageLimitText("R", "en")).toBe("17+");
});
