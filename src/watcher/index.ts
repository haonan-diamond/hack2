import {
  pollGoogleFolder,
  ensureGoogleWatchFresh,
  handleGoogleWebhook,
} from "../providers/google.js";
import {
  pollDropboxFolder,
  handleDropboxWebhook,
} from "../providers/dropbox.js";
import { sendFileAlerts } from "../email/sender.js";
import { config } from "../config.js";
import { loadStore, saveStore } from "../store.js";

let pollTimer: ReturnType<typeof setInterval> | null = null;
let watchRenewTimer: ReturnType<typeof setInterval> | null = null;

export async function runPollCycle(): Promise<void> {
  const alerts = [];

  try {
    const googleNew = await pollGoogleFolder();
    alerts.push(...googleNew);
  } catch (err) {
    console.error("[poll] Google error:", err);
  }

  try {
    const dropboxNew = await pollDropboxFolder();
    alerts.push(...dropboxNew);
  } catch (err) {
    console.error("[poll] Dropbox error:", err);
  }

  if (alerts.length > 0) {
    await sendFileAlerts(alerts);
  }
}

export function startPoller(): void {
  if (pollTimer) return;

  console.log(`[poll] Starting every ${config.pollIntervalMs}ms`);
  pollTimer = setInterval(() => {
    runPollCycle().catch((err) => console.error("[poll] Cycle failed:", err));
  }, config.pollIntervalMs);

  // Google watch renewal every 6 hours
  watchRenewTimer = setInterval(
    () => {
      ensureGoogleWatchFresh().catch((err) =>
        console.error("[google] Watch renewal failed:", err),
      );
    },
    6 * 60 * 60 * 1000,
  );
}

export function stopPoller(): void {
  if (pollTimer) clearInterval(pollTimer);
  if (watchRenewTimer) clearInterval(watchRenewTimer);
  pollTimer = null;
  watchRenewTimer = null;
}

export async function processGoogleWebhook(
  headers: Record<string, string | string[] | undefined>,
): Promise<void> {
  await handleGoogleWebhook(headers);
}

export async function processDropboxWebhook(body: unknown): Promise<void> {
  const accountIds: string[] = [];
  if (body && typeof body === "object" && "list_folder" in body) {
    const lf = (body as { list_folder?: { accounts?: string[] } }).list_folder;
    if (lf?.accounts) accountIds.push(...lf.accounts);
  }
  await handleDropboxWebhook(accountIds);
}

export function getWatcherStatus() {
  const store = loadStore();
  return {
    polling: Boolean(pollTimer),
    pollIntervalMs: config.pollIntervalMs,
    seenFileCount: store.seenFiles.length,
    lastAlertAt: store.lastAlertAt,
  };
}

export function recordAlertSent(): void {
  const store = loadStore();
  store.lastAlertAt = new Date().toISOString();
  saveStore(store);
}
