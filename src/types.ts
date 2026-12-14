export interface Track {
  id: string;
  title: string;
  filename: string;
  mime: string;
  size: number;
  fingerprint: string;
  addedAt: number;
  duration: number;
  position: number;
  completed: boolean;
  lastPlayed: number;
  summary?: string[];
}
export interface AudioFile {
  id: string;
  blob: Blob;
}
export interface Playlist {
  id: string;
  name: string;
  trackIds: string[];
  createdAt: number;
}
export interface Bookmark {
  id: string;
  trackId: string;
  time: number;
  note: string;
  createdAt: number;
}
export interface Settings {
  theme: "auto" | "light" | "dark";
  speed: number;
  skip: 5 | 10 | 15 | 30;
  smartResume: boolean;
  autoNext: boolean;
  repeat: "off" | "one" | "all";
  shuffle: boolean;
  queue: string[];
  currentId: string | null;
}
export const defaults: Settings = {
  theme: "auto",
  speed: 1,
  skip: 15,
  smartResume: true,
  autoNext: true,
  repeat: "off",
  shuffle: false,
  queue: [],
  currentId: null,
};
export type PlayerState = {
  track: Track | null;
  playing: boolean;
  loading: boolean;
  position: number;
  duration: number;
  speed: number;
  queue: string[];
  error: string | null;
  sleepUntil: number | null;
  sleepAtEnd: boolean;
};
