import { describe, expect, it } from "vitest";
import { nextTrack, insertNext, move, percent, time } from "../src/utils";
describe("playback queue", () => {
  it("advances and stops at the end", () => {
    expect(nextTrack(["a", "b"], "a", "off", false)).toBe("b");
    expect(nextTrack(["a", "b"], "b", "off", false)).toBeNull();
  });
  it("repeats one except on manual next", () => {
    expect(nextTrack(["a", "b"], "a", "one", false)).toBe("a");
    expect(nextTrack(["a", "b"], "a", "one", false, true)).toBe("b");
  });
  it("stops shuffled playback after every track unless repeat all is enabled", () => {
    expect(
      nextTrack(
        ["a", "b"],
        "b",
        "off",
        true,
        false,
        Math.random,
        new Set(["a", "b"]),
      ),
    ).toBeNull();
    expect(
      nextTrack(
        ["a", "b"],
        "b",
        "all",
        true,
        false,
        Math.random,
        new Set(["a", "b"]),
      ),
    ).toBe("a");
  });
  it("wraps repeat all", () => {
    expect(nextTrack(["a", "b"], "b", "all", false)).toBe("a");
  });
  it("shuffles without repeating current track", () => {
    expect(
      nextTrack(["a", "b", "c"], "b", "off", true, false, () => 0.99),
    ).toBe("c");
    expect(nextTrack([], "a", "all", true)).toBeNull();
  });
  it("places play-next after current and deduplicates", () => {
    expect(insertNext(["a", "b", "c"], "a", "c")).toEqual(["a", "c", "b"]);
    expect(insertNext([], null, "x")).toEqual(["x"]);
  });
  it("reorders without mutating input and guards boundaries", () => {
    const items = ["a", "b", "c"];
    expect(move(items, 1, -1)).toEqual(["b", "a", "c"]);
    expect(move(items, 0, -1)).toEqual(items);
    expect(items).toEqual(["a", "b", "c"]);
  });
});
describe("display values", () => {
  it("formats finite times and handles unavailable duration", () => {
    expect(time(3661)).toBe("1:01:01");
    expect(time(Infinity)).toBe("0:00");
    expect(percent(10, 0)).toBe(0);
    expect(percent(200, 100)).toBe(100);
  });
});
