import { getDb } from "./db";
import { isSyncDue, syncAll, type SyncResult } from "./sync";

const CHECK_EVERY_MS = 60 * 60 * 1000;

// On globalThis so dev-mode reloads don't start a second timer.
const globalForScheduler = globalThis as unknown as { nightjarSyncTimer?: NodeJS.Timeout };

/**
 * Checks hourly (and once at startup) whether a day has passed since the last sync,
 * so the app catches up after being closed and stays current while left running.
 */
export function startScheduler(): void {
  if (globalForScheduler.nightjarSyncTimer) return;
  const check = () => void runSyncIfDue();
  globalForScheduler.nightjarSyncTimer = setInterval(check, CHECK_EVERY_MS);
  globalForScheduler.nightjarSyncTimer.unref();
  check();
}

export async function runSyncIfDue(): Promise<void> {
  try {
    const db = getDb();
    if (isSyncDue(db)) logResult(await syncAll(db));
  } catch (error) {
    console.error("[sync] failed:", error);
  }
}

export function logResult(result: SyncResult | null): void {
  if (!result) {
    console.log("[sync] skipped: another sync is running");
    return;
  }
  const movies = result.movies ? `, fetched ${result.movies} movies` : "";
  const failed = result.failed ? `, ${result.failed} failed` : "";
  console.log(`[sync] checked ${result.checked} shows, ${result.newEpisodes} new episodes${movies}${failed}`);
}
