import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../src/services/db";
import type { AudioEngine } from "../src/services/player";
class MockAudio extends EventTarget {
  preload = "";
  currentTime = 0;
  duration = 100;
  playbackRate = 1;
  readyState = 0;
  ended = false;
  paused = true;
  rejectPlay = false;
  private source = "";
  set src(value: string) {
    this.source = value;
    queueMicrotask(() => {
      this.readyState = 1;
      this.dispatchEvent(new Event("loadedmetadata"));
    });
  }
  get src() {
    return this.source;
  }
  getAttribute() {
    return this.source;
  }
  removeAttribute() {
    this.source = "";
    this.readyState = 0;
  }
  canPlayType() {
    return "probably";
  }
  load() {}
  async play() {
    if (this.rejectPlay) throw new Error("blocked");
    this.paused = false;
    this.dispatchEvent(new Event("play"));
  }
  pause() {
    if (!this.paused) {
      this.paused = true;
      this.dispatchEvent(new Event("pause"));
    }
  }
}
let Engine: typeof AudioEngine;
beforeAll(async () => {
  vi.stubGlobal("Audio", MockAudio);
  vi.stubGlobal("document", new EventTarget());
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("navigator", {});
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  Engine = (await import("../src/services/player")).AudioEngine;
});
beforeEach(async () => {
  await db.open();
  await Promise.all(db.tables.map((t) => t.clear()));
  for (const id of ["a", "b"]) {
    await db.tracks.add({
      id,
      title: id,
      filename: `${id}.mp3`,
      mime: "audio/mpeg",
      size: 4,
      fingerprint: id,
      addedAt: 1,
      duration: 100,
      position: 25,
      completed: false,
      lastPlayed: 1,
    });
    await db.files.add({ id, blob: new Blob(["test"]) });
  }
});
describe("single-element audio engine", () => {
  it("restores without autoplay, seeks, persists and handles play/pause", async () => {
    const e = new Engine();
    await e.load("a", false);
    await Promise.resolve();
    expect(e.snapshot().playing).toBe(false);
    expect(e.audio.currentTime).toBe(25);
    await e.play();
    expect(e.snapshot().playing).toBe(true);
    expect(e.audio.currentTime).toBe(20);
    e.seek(45);
    e.pause();
    await e.persist();
    expect((await db.tracks.get("a"))?.position).toBe(45);
    expect(e.snapshot().playing).toBe(false);
  });
  it("handles rejected playback and missing audio", async () => {
    const e = new Engine();
    (e.audio as unknown as MockAudio).rejectPlay = true;
    await e.load("a");
    expect(e.snapshot().error).toMatch(/could not start/);
    await db.files.delete("b");
    await e.load("b");
    expect(e.snapshot().error).toMatch(/missing/);
    expect(e.snapshot().playing).toBe(false);
  });
  it("keeps only the latest rapid load and revokes stale URLs", async () => {
    const e = new Engine();
    await e.load("a", false);
    const audio = e.audio;
    await Promise.all([e.load("a", false), e.load("b", false)]);
    expect(e.snapshot().track?.id).toBe("b");
    expect(e.audio).toBe(audio);
    expect(URL.revokeObjectURL).toHaveBeenCalled();
  });
  it("checks wall clock after a delayed sleep timer and clears a deleted current track", async () => {
    const e = new Engine();
    await e.load("a");
    const now = Date.now();
    e.setSleep(5);
    vi.spyOn(Date, "now").mockReturnValue(now + 6 * 60000);
    e.audio.dispatchEvent(new Event("timeupdate"));
    expect(e.snapshot().playing).toBe(false);
    expect(e.snapshot().sleepUntil).toBeNull();
    vi.restoreAllMocks();
    await e.remove(["a"]);
    expect(e.snapshot().track).toBeNull();
  });
  it("marks near-end progress completed", async () => {
    const e = new Engine();
    await e.load("a", false);
    e.seek(99);
    await e.persist();
    expect((await db.tracks.get("a"))?.completed).toBe(true);
  });
  it("imports sequentially, skips duplicates and reconnects missing audio without a second track", async () => {
    const { importAudio } = await import("../src/services/import");
    const file = new File(["abcd"], "new.mp3", {
      type: "audio/mpeg",
      lastModified: 123,
    });
    const progress = vi.fn();
    const result = await importAudio(
      [file, file, new File(["bad"], "unsupported.txt")],
      progress,
    );
    expect(result.imported).toBe(1);
    expect(result.duplicates).toBe(1);
    expect(result.errors).toHaveLength(1);
    expect(progress).toHaveBeenLastCalledWith(3, 3);
    const track = await db.tracks
      .where("fingerprint")
      .equals("new.mp3:4:123")
      .first();
    await db.files.delete(track!.id);
    await importAudio([file], progress);
    expect(await db.tracks.count()).toBe(3);
    expect(await db.files.get(track!.id)).toBeDefined();
  });
});
