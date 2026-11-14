export function time(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const n = Math.floor(seconds);
  const m = Math.floor(n / 60);
  return `${m >= 60 ? `${Math.floor(m / 60)}:` : ""}${m >= 60 ? String(m % 60).padStart(2, "0") : m}:${String(n % 60).padStart(2, "0")}`;
}
export const bytes = (n: number) =>
  n >= 1024 ** 3
    ? `${(n / 1024 ** 3).toFixed(1)} GB`
    : `${(n / 1024 ** 2).toFixed(1)} MB`;
export const percent = (position: number, duration: number) =>
  duration > 0 ? Math.min(100, Math.round((position / duration) * 100)) : 0;
export const message = (e: unknown) =>
  e instanceof Error
    ? /quota/i.test(e.name + e.message)
      ? "Not enough storage. Free some space and try again."
      : e.message
    : "Something went wrong. Please try again.";
export function nextTrack(
  queue: string[],
  current: string | null,
  repeat: "off" | "one" | "all",
  shuffle: boolean,
  manual = false,
  random = Math.random,
  played: ReadonlySet<string> = new Set(),
): string | null {
  if (!queue.length) return null;
  if (repeat === "one" && !manual && current && queue.includes(current))
    return current;
  if (shuffle && queue.length > 1) {
    let rest = queue.filter((id) => id !== current && !played.has(id));
    if (!rest.length && repeat === "all")
      rest = queue.filter((id) => id !== current);
    return rest[Math.floor(random() * rest.length)] ?? null;
  }
  const index = queue.indexOf(current ?? "");
  return queue[index + 1] ?? (repeat === "all" ? queue[0] : null);
}
export function insertNext(
  queue: string[],
  current: string | null,
  id: string,
) {
  const rest = queue.filter((item) => item !== id);
  rest.splice(current ? Math.max(0, rest.indexOf(current) + 1) : 0, 0, id);
  return rest;
}
export function move<T>(items: T[], index: number, by: number): T[] {
  const result = [...items];
  const to = index + by;
  if (index < 0 || index >= items.length || to < 0 || to >= items.length)
    return result;
  [result[index], result[to]] = [result[to], result[index]];
  return result;
}
