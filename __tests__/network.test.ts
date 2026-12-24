import { getJson } from "../src/http";
import { collectWithGrace, firstUsable } from "../src/race";

const answer = (status: number, body: unknown) => ({
  ok: status < 400,
  status,
  json: async () => {
    if (body === undefined) throw new SyntaxError("not JSON");
    return body;
  },
});
const after = <T,>(ms: number, value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));
const never = <T,>() => new Promise<T>(() => {});
const fetchMock = jest.fn();

beforeEach(() => {
  jest.useFakeTimers();
  fetchMock.mockReset();
  (globalThis as any).fetch = fetchMock;
});
afterEach(() => jest.useRealTimers());

describe("getJson", () => {
  test("repeats after a sleeping server's HTML error page", async () => {
    fetchMock.mockResolvedValueOnce(answer(502, undefined)).mockResolvedValueOnce(answer(200, { success: true, data: 1 }));
    const result = getJson("u1");
    await jest.advanceTimersByTimeAsync(1000);
    await expect(result).resolves.toEqual({ success: true, data: 1 });
  });
  test("does not repeat a 404", async () => {
    fetchMock.mockResolvedValue(answer(404, { success: false, error: { message: "gone" } }));
    await expect(getJson("u2")).rejects.toThrow("gone");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  test("gives up on a server that never answers", async () => {
    fetchMock.mockImplementation((_u, { signal }) => new Promise((_r, reject) => signal.addEventListener("abort", () => reject(new Error("aborted")))));
    const result = expect(getJson("u3")).rejects.toThrow("aborted");
    await jest.advanceTimersByTimeAsync(3 * 35000 + 4000);
    await result;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
  test("shares one request between simultaneous callers, then asks again", async () => {
    fetchMock.mockResolvedValue(answer(200, { success: true, data: 1 }));
    await Promise.all([getJson("u4"), getJson("u4")]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await getJson("u4");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("firstUsable", () => {
  const usable = (v: string) => v !== "";
  test("does not ask the second source when the first answers in time", async () => {
    const second = jest.fn(() => after(1, "b"));
    const result = firstUsable([() => after(100, "a"), second], usable, 4000);
    await jest.advanceTimersByTimeAsync(5000);
    await expect(result).resolves.toBe("a");
    expect(second).not.toHaveBeenCalled();
  });
  test("moves on from a source that hangs, fails or has nothing", async () => {
    const hung = firstUsable([() => never<string>(), () => after(100, "b")], usable, 4000);
    await jest.advanceTimersByTimeAsync(4100);
    await expect(hung).resolves.toBe("b");
    await expect(firstUsable([() => Promise.reject(new Error("x")), async () => "b"], usable, 4000)).resolves.toBe("b");
    await expect(firstUsable([async () => "", async () => "b"], usable, 4000)).resolves.toBe("b");
  });
  test("still takes a slow first source when the second has nothing", async () => {
    const result = firstUsable([() => after(9000, "a"), async () => ""], usable, 4000);
    await jest.advanceTimersByTimeAsync(9000);
    await expect(result).resolves.toBe("a");
  });
  test("null when nothing is usable", async () => {
    await expect(firstUsable([async () => "", async () => ""], usable, 4000)).resolves.toBeNull();
    await expect(firstUsable([], usable, 4000)).resolves.toBeNull();
  });
});

describe("collectWithGrace", () => {
  const usable = (v: string) => v !== "";
  test("keeps the original order and drops failures", async () => {
    const result = collectWithGrace([after(200, "a"), Promise.reject(new Error("x")), after(100, "c")], usable, 4000);
    await jest.advanceTimersByTimeAsync(200);
    await expect(result).resolves.toEqual(["a", "c"]);
  });
  test("stops waiting for a hung source once another has an answer", async () => {
    const result = collectWithGrace([never<string>(), after(100, "b")], usable, 4000);
    await jest.advanceTimersByTimeAsync(4100);
    await expect(result).resolves.toEqual(["b"]);
  });
  test("an empty answer does not start the countdown", async () => {
    const result = collectWithGrace([after(9000, "a"), after(10, "")], usable, 4000);
    await jest.advanceTimersByTimeAsync(9000);
    await expect(result).resolves.toEqual(["a", ""]);
    await expect(collectWithGrace([], usable, 1)).resolves.toEqual([]);
  });
});
