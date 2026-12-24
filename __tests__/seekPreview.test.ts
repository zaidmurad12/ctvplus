import { previewServerUrl } from "../src/seekPreview";
import { numberedEpisodeName, watchedCountText } from "../src/nextEpisode";
import type { Episode, StreamServer } from "../src/api";

const server = (quality: string, url: string) => ({ quality, url } as StreamServer);

describe("previewServerUrl", () => {
  test("takes the lightest mp4, from the playing host when it has one", () => {
    const servers = [
      server("1080p", "https://a.example/1080.mp4"),
      server("240p", "https://b.example/240.mp4?Expires=1&Signature=x%3D"),
      server("240p", "https://a.example/240.mp4"),
      server("360p", "https://a.example/360.mp4"),
    ];
    expect(previewServerUrl(servers, "https://a.example/1080.mp4")).toBe("https://a.example/240.mp4");
    expect(previewServerUrl(servers, "https://b.example/1080.mp4")).toBe("https://b.example/240.mp4?Expires=1&Signature=x%3D");
  });
  test("none when only heavy files or streams exist", () => {
    expect(previewServerUrl([server("1080p", "https://a.example/1080.mp4"), server("240p", "https://a.example/240.m3u8"), server("auto", "https://a.example/x.mp4")])).toBeNull();
    expect(previewServerUrl([])).toBeNull();
  });
});

test("episode names and the watched count", () => {
  expect(numberedEpisodeName({ number: 4 } as Episode, "ar", "ar")).toBe("الحلقة 4");
  expect(watchedCountText(2, 8, "ar")).toBe("شاهدت 2 من 8 حلقات");
  expect(watchedCountText(2, 24, "ar")).toBe("شاهدت 2 من 24 حلقة");
});
