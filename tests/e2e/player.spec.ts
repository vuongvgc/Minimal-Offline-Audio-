import { mkdtempSync, existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, expect, type Page } from "@playwright/test";
const fixtureDir = mkdtempSync(join(tmpdir(), "simple-player-e2e-"));
function wav() {
  const rate = 8000,
    samples = rate * 30;
  const buffer = Buffer.alloc(44 + samples * 2);
  buffer.write("RIFF");
  buffer.writeUInt32LE(buffer.length - 8, 4);
  buffer.write("WAVEfmt ", 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(rate, 24);
  buffer.writeUInt32LE(rate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++)
    buffer.writeInt16LE(
      Math.round(Math.sin((i / rate) * 440 * Math.PI * 2) * 100),
      44 + i * 2,
    );
  return buffer;
}
async function importTrack(page: Page, name = "Learning.wav") {
  const path = join(fixtureDir, name);
  if (!existsSync(path)) writeFileSync(path, wav());
  await page.getByLabel("Import audio files").setInputFiles(path);
  await expect(
    page.getByRole("button", {
      name: `Play ${name.replace(".wav", "")}`,
      exact: true,
    }),
  ).toBeVisible();
}
test("audio import, play, seek, bookmark, playlist, resume and theme persist", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await importTrack(page);
  await page
    .getByRole("button", { name: "Play Learning", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Pause", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => navigator.mediaSession?.metadata?.title),
  ).toBe("Learning");
  await page.getByRole("button", { name: "Open now playing" }).click();
  await expect(
    page.getByRole("heading", { name: "Learning", exact: true }),
  ).toBeVisible();
  await page.locator("#seek").fill("12");
  await page
    .locator(".main-controls")
    .getByRole("button", { name: "Pause", exact: true })
    .click();
  await page.getByRole("button", { name: "Bookmarks", exact: true }).click();
  await page.getByLabel("Bookmark note").fill("A useful thought");
  await page.getByRole("button", { name: /Save at/ }).click();
  await expect(page.getByText("A useful thought")).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.reload();
  await page.getByRole("button", { name: "Open now playing" }).click();
  await expect(page.locator("#seek")).toHaveValue(/1[2-4](\.\d+)?/);
  await expect(
    page
      .locator(".main-controls")
      .getByRole("button", { name: "Play", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Library", exact: true }).click();
  await page.getByRole("button", { name: /Playlists/ }).click();
  await page.getByLabel("Playlist name", { exact: true }).fill("Study");
  await page
    .getByRole("button", { name: "Create playlist", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Study", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: /All audio/ }).click();
  await page.getByRole("button", { name: "Options for Learning" }).click();
  await page
    .getByLabel("Add to playlist", { exact: true })
    .selectOption({ label: "Study" });
  await page.getByRole("button", { name: /Playlists/ }).click();
  await page.getByRole("button", { name: /Study/ }).click();
  await expect(
    page.getByRole("button", { name: "Play Learning", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Dark", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(errors).toEqual([]);
});
test("installed shell and imported audio work offline after reload", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await importTrack(page, "Offline.wav");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Library.", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Play Offline", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Pause", exact: true }),
  ).toBeVisible();
});
test("duplicate imports and confirmed deletes keep data safe", async ({
  page,
}) => {
  await page.goto("/");
  await importTrack(page);
  await importTrack(page);
  await expect(page.getByText(/1 already in library/)).toBeVisible();
  await page.getByRole("button", { name: "Options for Learning" }).click();
  page.once("dialog", (d) => d.dismiss());
  await page.getByRole("button", { name: "Delete audio", exact: true }).click();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await expect(
    page.getByRole("button", { name: "Play Learning", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Options for Learning" }).click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete audio", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Your library starts here." }),
  ).toBeVisible();
});

test("responsive layout, settings and real empty state have no horizontal overflow", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Your library starts here." }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/library-mobile.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({
    path: "test-results/library-desktop.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.screenshot({
    path: "test-results/settings-desktop.png",
    fullPage: true,
  });
});

test("full backup restores actual audio into an empty browser library", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await importTrack(page, "Backup.wav");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const downloadPromise = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export full backup", exact: true })
    .click();
  const download = await downloadPromise;
  const backupPath = await download.path();
  expect(backupPath).toBeTruthy();
  // Use a second origin-isolated context so this exercises a genuinely empty IndexedDB.
  const fresh = await context.browser()!.newContext();
  const target = await fresh.newPage();
  await target.goto("/");
  await target.getByRole("button", { name: "Settings", exact: true }).click();
  target.once("dialog", (dialog) => dialog.accept());
  await target.getByLabel("Restore backup file").setInputFiles(backupPath!);
  await expect(
    target.getByText(/Backup restored: 1 tracks checked/),
  ).toBeVisible();
  await target.getByRole("button", { name: "Library", exact: true }).click();
  await target
    .getByRole("button", { name: "Play Backup", exact: true })
    .click();
  await expect(
    target.getByRole("button", { name: "Pause", exact: true }),
  ).toBeVisible();
  await fresh.close();
});

test("queue editing, sleep timer and driving controls are functional", async ({
  page,
}) => {
  await page.goto("/");
  await importTrack(page, "First.wav");
  await importTrack(page, "Second.wav");
  await page.getByRole("button", { name: "Play First", exact: true }).click();
  await page.getByRole("button", { name: "Open now playing" }).click();
  await page.getByRole("button", { name: /Queue/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Move queue item 2 up" }).click();
  await page.getByRole("button", { name: "Remove queue item 1" }).click();
  await expect(page.getByText("1 tracks", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Clear queue", exact: true }).click();
  await expect(
    page.getByText("Add tracks from the library menu."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Sleep timer", exact: true }).click();
  await page.getByRole("button", { name: "5 min", exact: true }).click();
  await expect(
    page.locator(".player-tools").getByRole("button", { name: /[45]:\d\d/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByText("DRIVING MODE", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Play", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Exit driving mode", exact: true })
    .click();
  await expect(
    page.getByRole("navigation", { name: "Main navigation" }),
  ).toBeVisible();
});
