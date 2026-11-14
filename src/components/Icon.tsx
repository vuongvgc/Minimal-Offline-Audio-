import type { CSSProperties } from "react";
export type IconName =
  | "play"
  | "pause"
  | "library"
  | "settings"
  | "plus"
  | "search"
  | "more"
  | "back"
  | "next"
  | "previous"
  | "rewind"
  | "forward"
  | "bookmark"
  | "queue"
  | "clock"
  | "close"
  | "check"
  | "headphones"
  | "arrow"
  | "shuffle"
  | "repeat"
  | "sun"
  | "moon"
  | "download"
  | "chevron"
  | "car"
  | "folder"
  | "music";
const paths: Record<IconName, string> = {
  play: "m9 5 11 7-11 7V5Z",
  pause: "M8 5v14M16 5v14",
  library: "M4 4v16M9 4v16M14 4v16M18 4l3 16",
  settings:
    "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM10 2h4l1 3 3 1 3 3-2 3 2 3-3 3-3 1-1 3h-4l-1-3-3-1-3-3 2-3-2-3 3-3 3-1 1-3Z",
  plus: "M12 5v14M5 12h14",
  search: "M21 21l-5-5M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  back: "m14 5-7 7 7 7",
  next: "m5 5 10 7-10 7V5ZM19 5v14",
  previous: "m19 5-10 7 10 7V5ZM5 5v14",
  rewind: "M4 11a8 8 0 1 1 2 7M4 4v7h7",
  forward: "M20 11a8 8 0 1 0-2 7M20 4v7h-7",
  bookmark: "M6 3h12v18l-6-4-6 4V3Z",
  queue: "M4 5h16M4 10h16M4 15h8M16 14l5 4-5 4v-8Z",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 7v5l3 2",
  close: "m6 6 12 12M6 18 18 6",
  check: "m5 12 4 4L19 6",
  headphones: "M4 14v-3a8 8 0 0 1 16 0v3M4 12h3v8H4v-8ZM17 12h3v8h-3v-8Z",
  arrow: "M12 19V5m-6 6 6-6 6 6",
  shuffle: "M3 6h3l12 12h3M3 18h3L18 6h3m-4-4 4 4-4 4m0 4 4 4-4 4",
  repeat: "m17 2 4 4-4 4M3 10V6h18M7 22l-4-4 4-4m14 0v4H3",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1",
  moon: "M20 15A8 8 0 0 1 9 4a9 9 0 1 0 11 11Z",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
  chevron: "m9 5 7 7-7 7",
  car: "M5 10l2-6h10l2 6M3 10h18v8H3v-8ZM5 18v3m14-3v3M6 14h1m10 0h1",
  folder: "M3 6h7l2 3h9v11H3V6Z",
  music:
    "M9 18V5l11-2v12M9 18a3 3 0 1 1-3-3c1 0 3 0 3 3Zm11-3a3 3 0 1 1-3-3c1 0 3 0 3 3Z",
};
export function Icon({
  name,
  size = 22,
  style,
}: {
  name: IconName;
  size?: number;
  style?: CSSProperties;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={name === "play" ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={style}
    >
      <path d={paths[name]} />
    </svg>
  );
}
