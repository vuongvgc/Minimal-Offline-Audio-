import { useSyncExternalStore } from "react";
import { db, loadSettings, saveSettings } from "./db";
import { defaults, type PlayerState, type Settings } from "../types";
import { insertNext, message, nextTrack } from "../utils";
export class AudioEngine {
  readonly audio: HTMLAudioElement;
  private lifecycle = new AbortController();
  private listeners = new Set<() => void>();
  private settings: Settings = { ...defaults };
  private state: PlayerState = {
    track: null,
    playing: false,
    loading: false,
    position: 0,
    duration: 0,
    speed: 1,
    queue: [],
    error: null,
    sleepUntil: null,
    sleepAtEnd: false,
  };
  private url: string | null = null;
  private generation = 0;
  private played = new Set<string>();
  private lastSaved = 0;
  private lastRendered = 0;
  private metadataListener: (() => void) | null = null;
  private sleepTimeout: ReturnType<typeof setTimeout> | null = null;
  private initialized = false;
  constructor() {
    const on = (target: EventTarget, type: string, handler: EventListener) =>
      target.addEventListener(type, handler, { signal: this.lifecycle.signal });
    this.audio = new Audio();
    this.audio.preload = "metadata";
    on(this.audio, "play", () => this.update({ playing: true, error: null }));
    on(this.audio, "pause", () => {
      this.update({ playing: false });
      void this.persist();
    });
    on(this.audio, "waiting", () => this.update({ loading: true }));
    on(this.audio, "playing", () => this.update({ loading: false }));
    on(this.audio, "canplay", () => this.update({ loading: false }));
    on(this.audio, "timeupdate", () => this.tick());
    on(this.audio, "seeked", () => {
      this.syncPosition();
      void this.persist();
    });
    on(this.audio, "ratechange", () => this.syncPosition());
    on(this.audio, "ended", () => {
      void this.ended().catch((e) => this.fail(e));
    });
    on(this.audio, "error", () => {
      if (this.audio.getAttribute("src")) {
        this.update({
          loading: false,
          playing: false,
          error:
            "This file could not be played. It may be damaged or use an unsupported codec.",
        });
      }
    });
    on(document, "visibilitychange", () => {
      this.checkSleep();
      void this.persist();
      this.syncPosition();
    });
    on(window, "pagehide", () => {
      void this.persist();
    });
    on(window, "pageshow", () => this.checkSleep());
    // Interruptions are reflected by the native pause event. Never resume on visibility,
    // headset reconnection, or focus changes without an explicit play action.
    this.registerMediaSession();
  }
  dispose() {
    this.pause();
    ++this.generation;
    this.lifecycle.abort();
    this.clearSource();
    this.setSleep(null);
    this.listeners.clear();
    if ("mediaSession" in navigator)
      for (const action of [
        "play",
        "pause",
        "stop",
        "previoustrack",
        "nexttrack",
        "seekbackward",
        "seekforward",
        "seekto",
      ] as MediaSessionAction[]) {
        try {
          navigator.mediaSession.setActionHandler(action, null);
        } catch {
          /* Optional action. */
        }
      }
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  snapshot = () => this.state;
  private update(patch: Partial<PlayerState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((fn) => fn());
    if ("mediaSession" in navigator)
      navigator.mediaSession.playbackState = this.state.playing
        ? "playing"
        : this.state.track
          ? "paused"
          : "none";
  }
  fail(e: unknown) {
    this.update({ error: message(e), loading: false });
  }
  clearError() {
    this.update({ error: null });
  }
  async init() {
    if (this.initialized) return;
    this.initialized = true;
    this.settings = await loadSettings();
    const valid = new Set(await db.tracks.toCollection().primaryKeys());
    const queue = this.settings.queue.filter((id) => valid.has(id));
    this.configure({ ...this.settings, queue }, false);
    if (this.settings.currentId && valid.has(this.settings.currentId))
      await this.load(this.settings.currentId, false);
  }
  configure(patch: Partial<Settings>, save = true) {
    if (patch.shuffle !== undefined && patch.shuffle !== this.settings.shuffle)
      this.played = new Set(this.state.track ? [this.state.track.id] : []);
    this.settings = { ...this.settings, ...patch };
    this.audio.playbackRate = this.settings.speed;
    this.update({ speed: this.settings.speed, queue: this.settings.queue });
    this.syncPosition();
    return save
      ? saveSettings(patch).catch((e) => this.fail(e))
      : Promise.resolve();
  }
  async load(id: string, autoplay = true, start?: number) {
    const token = ++this.generation;
    await this.persist();
    if (token !== this.generation) return;
    this.audio.pause();
    this.clearSource();
    this.update({ loading: true, playing: false, error: null });
    const [track, file] = await Promise.all([
      db.tracks.get(id),
      db.files.get(id),
    ]);
    if (token !== this.generation) return;
    if (!track || !file) {
      this.update({
        track: track ?? null,
        position: 0,
        duration: track?.duration ?? 0,
      });
      this.fail(
        new Error(
          "Audio is missing. Import the original file to reconnect it.",
        ),
      );
      return;
    }
    if (
      this.played.size >= this.state.queue.length &&
      this.settings.repeat === "all"
    )
      this.played.clear();
    this.played.add(id);
    this.url = URL.createObjectURL(file.blob);
    const position = start ?? (track.completed ? 0 : track.position);
    this.update({ track, position, duration: track.duration });
    this.metadataListener = () => {
      if (token !== this.generation) return;
      const duration = Number.isFinite(this.audio.duration)
        ? this.audio.duration
        : 0;
      this.audio.currentTime = Math.min(position, Math.max(0, duration - 0.1));
      this.update({ duration, loading: false });
      this.syncPosition();
      void db.tracks.update(id, { duration }).catch((e) => this.fail(e));
    };
    this.audio.addEventListener("loadedmetadata", this.metadataListener, {
      once: true,
    });
    this.audio.src = this.url;
    this.audio.playbackRate = this.settings.speed;
    this.configure({ currentId: id });
    if ("mediaSession" in navigator && typeof MediaMetadata !== "undefined")
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: "Simple Player",
        album: "Personal audio",
      });
    this.lastSaved = Date.now();
    if (autoplay) await this.play(false, token);
  }
  private clearSource() {
    if (this.metadataListener)
      this.audio.removeEventListener("loadedmetadata", this.metadataListener);
    this.metadataListener = null;
    this.audio.removeAttribute("src");
    this.audio.load();
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = null;
  }
  async play(smart = true, expected = this.generation) {
    if (!this.url || !this.state.track) return;
    if (this.checkSleep()) return;
    if (smart && this.settings.smartResume && this.audio.currentTime > 0)
      this.seek(this.audio.currentTime - 5);
    if (this.audio.ended) this.seek(0);
    try {
      await this.audio.play();
      if (expected === this.generation)
        await db.tracks.update(this.state.track!.id, {
          lastPlayed: Date.now(),
        });
    } catch (e) {
      if (
        expected === this.generation &&
        !(e instanceof DOMException && e.name === "AbortError")
      )
        this.fail(
          new Error("Playback could not start. Tap Play to try again."),
        );
    }
  }
  pause() {
    this.audio.pause();
    this.update({ playing: false });
    void this.persist();
  }
  toggle() {
    if (this.state.playing) this.pause();
    else void this.play();
  }
  seek(position: number) {
    if (!Number.isFinite(position) || this.audio.readyState < 1) return;
    const max = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
    this.audio.currentTime = Math.max(0, Math.min(position, max));
    this.update({ position: this.audio.currentTime });
    this.syncPosition();
  }
  skip(direction: number) {
    this.seek(this.audio.currentTime + this.settings.skip * direction);
  }
  async next() {
    const id = nextTrack(
      this.state.queue,
      this.state.track?.id ?? null,
      this.settings.repeat,
      this.settings.shuffle,
      true,
      Math.random,
      this.played,
    );
    if (id) await this.load(id, true, 0);
  }
  async previous() {
    if (this.audio.currentTime > 3) {
      this.seek(0);
      return;
    }
    const i = this.state.queue.indexOf(this.state.track?.id ?? "");
    const id =
      this.state.queue[i - 1] ??
      (this.settings.repeat === "all" ? this.state.queue.at(-1) : null);
    if (id) await this.load(id, true, 0);
    else this.seek(0);
  }
  async playList(ids: string[], first = ids[0]) {
    this.played.clear();
    this.configure({ queue: [...new Set(ids)] });
    if (first) await this.load(first);
  }
  enqueue(id: string, next = false) {
    this.configure({
      queue: next
        ? insertNext(this.state.queue, this.state.track?.id ?? null, id)
        : [...new Set([...this.state.queue, id])],
    });
  }
  private async ended() {
    const token = this.generation;
    await this.persist(true);
    if (token !== this.generation) return;
    if (this.state.sleepAtEnd || this.checkSleep()) {
      this.setSleep(null);
      this.pause();
      return;
    }
    if (this.settings.repeat === "one") {
      this.seek(0);
      await this.play(false);
      return;
    }
    if (!this.settings.autoNext) {
      this.update({ playing: false });
      return;
    }
    const next = nextTrack(
      this.state.queue,
      this.state.track?.id ?? null,
      this.settings.repeat,
      this.settings.shuffle,
      false,
      Math.random,
      this.played,
    );
    if (next) await this.load(next, true, 0);
    else this.update({ playing: false });
  }
  async persist(ended = false) {
    const track = this.state.track;
    if (!track || !this.url || this.audio.readyState < 1) return;
    const position = this.audio.currentTime;
    const duration = this.audio.duration;
    const completed =
      ended ||
      (Number.isFinite(duration) &&
        duration > 0 &&
        position / duration >= 0.98);
    try {
      await db.tracks.update(track.id, {
        position,
        duration: Number.isFinite(duration) ? duration : 0,
        completed,
      });
    } catch (e) {
      this.fail(e);
    }
  }
  private tick() {
    this.checkSleep();
    const now = Date.now();
    if (now - this.lastRendered > 250) {
      this.lastRendered = now;
      this.update({ position: this.audio.currentTime });
      this.syncPosition();
    }
    if (now - this.lastSaved > 10000) {
      this.lastSaved = now;
      void this.persist();
    }
  }
  setSleep(minutes: number | "end" | null) {
    if (this.sleepTimeout) clearTimeout(this.sleepTimeout);
    this.update({
      sleepUntil:
        typeof minutes === "number" ? Date.now() + minutes * 60000 : null,
      sleepAtEnd: minutes === "end",
    });
    if (typeof minutes === "number")
      this.sleepTimeout = setTimeout(() => this.checkSleep(), minutes * 60000);
  }
  private checkSleep() {
    if (this.state.sleepUntil && Date.now() >= this.state.sleepUntil) {
      this.setSleep(null);
      this.pause();
      return true;
    }
    return false;
  }
  async remove(ids: string[]) {
    if (this.state.track && ids.includes(this.state.track.id)) {
      this.pause();
      ++this.generation;
      this.clearSource();
      this.update({ track: null, position: 0, duration: 0, loading: false });
      this.configure({ currentId: null });
    }
    this.configure({
      queue: this.state.queue.filter((id) => !ids.includes(id)),
    });
  }
  refreshTitle(id: string, title: string) {
    if (this.state.track?.id !== id) return;
    this.update({ track: { ...this.state.track, title } });
    if ("mediaSession" in navigator && navigator.mediaSession.metadata)
      navigator.mediaSession.metadata.title = title;
  }
  private syncPosition() {
    if (
      !("mediaSession" in navigator) ||
      !navigator.mediaSession.setPositionState
    )
      return;
    const duration = this.audio.duration;
    if (!Number.isFinite(duration) || duration <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration,
        position: Math.max(0, Math.min(this.audio.currentTime, duration)),
        playbackRate: this.audio.playbackRate,
      });
    } catch {
      /* Older browsers may reject this optional API. */
    }
  }
  private registerMediaSession() {
    if (!("mediaSession" in navigator)) return;
    const actions: Partial<
      Record<MediaSessionAction, MediaSessionActionHandler>
    > = {
      play: () => {
        void this.play();
      },
      pause: () => this.pause(),
      stop: () => {
        this.pause();
        this.seek(0);
      },
      previoustrack: () => {
        void this.previous().catch((e) => this.fail(e));
      },
      nexttrack: () => {
        void this.next().catch((e) => this.fail(e));
      },
      seekbackward: (details) =>
        this.seek(
          this.audio.currentTime - (details.seekOffset ?? this.settings.skip),
        ),
      seekforward: (details) =>
        this.seek(
          this.audio.currentTime + (details.seekOffset ?? this.settings.skip),
        ),
      seekto: (details) => {
        if (details.seekTime !== undefined) this.seek(details.seekTime);
      },
    };
    for (const [action, handler] of Object.entries(actions)) {
      try {
        navigator.mediaSession.setActionHandler(
          action as MediaSessionAction,
          handler!,
        );
      } catch {
        /* Capability varies by browser. */
      }
    }
  }
}
export const player = new AudioEngine();
export const usePlayer = () =>
  useSyncExternalStore(player.subscribe, player.snapshot);

if (import.meta.hot) import.meta.hot.dispose(() => player.dispose());
