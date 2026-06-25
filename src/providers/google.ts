import { google } from "googleapis";
import { v4 as uuidv4 } from "uuid";
import { config } from "../config.js";
import {
  loadStore,
  saveStore,
  markSeen,
  type GoogleTokens,
  type GoogleWatch,
} from "../store.js";
import { sendFileAlerts, type FileAlert } from "../email/sender.js";

function oauth2Client(tokens?: GoogleTokens) {
  const client = new google.auth.OAuth2(
    config.google.clientId,
    config.google.clientSecret,
    config.google.redirectUri(),
  );
  if (tokens) {
    client.setCredentials(tokens);
  }
  return client;
}

export function getGoogleAuthUrl(): string {
  return oauth2Client().generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: config.google.scopes,
  });
}

export async function handleGoogleCallback(code: string): Promise<void> {
  const client = oauth2Client();
  const { tokens } = await client.getToken(code);
  const store = loadStore();
  store.google = tokens as GoogleTokens;
  saveStore(store);
}

function driveClient(tokens: GoogleTokens) {
  return google.drive({ version: "v3", auth: oauth2Client(tokens) });
}

export async function registerGoogleWatch(): Promise<GoogleWatch | null> {
  const store = loadStore();
  if (!store.google?.access_token) {
    console.warn("[google] Not connected — skip watch registration");
    return null;
  }

  const folderId = config.google.folderId;
  if (!folderId) {
    console.warn("[google] GOOGLE_FOLDER_ID not set");
    return null;
  }

  const drive = driveClient(store.google);
  const channelId = uuidv4();
  const webhookUrl = `${config.baseUrl.replace(/\/$/, "")}/webhooks/google`;

  const res = await drive.files.watch({
    fileId: folderId,
    supportsAllDrives: true,
    requestBody: {
      id: channelId,
      type: "web_hook",
      address: webhookUrl,
    },
  });

  const watch: GoogleWatch = {
    channelId,
    resourceId: res.data.resourceId!,
    expiration: Number(res.data.expiration),
    folderId,
  };

  store.googleWatch = watch;
  saveStore(store);
  console.log(`[google] Watch registered until ${new Date(watch.expiration).toISOString()}`);
  return watch;
}

export async function stopGoogleWatch(): Promise<void> {
  const store = loadStore();
  const watch = store.googleWatch;
  if (!watch || !store.google) return;

  try {
    const drive = driveClient(store.google);
    await drive.channels.stop({
      requestBody: {
        id: watch.channelId,
        resourceId: watch.resourceId,
      },
    });
  } catch (err) {
    console.warn("[google] Failed to stop watch:", err);
  }

  delete store.googleWatch;
  saveStore(store);
}

async function listFolderFiles(
  tokens: GoogleTokens,
  folderId: string,
): Promise<FileAlert[]> {
  const drive = driveClient(tokens);
  const q = `'${folderId}' in parents and trashed = false`;
  const res = await drive.files.list({
    q,
    fields: "files(id,name,modifiedTime,webViewLink,mimeType)",
    orderBy: "modifiedTime desc",
    pageSize: 50,
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  });

  return (res.data.files ?? [])
    .filter((f) => f.mimeType !== "application/vnd.google-apps.folder")
    .map((f) => ({
      provider: "google" as const,
      id: f.id!,
      name: f.name ?? "unnamed",
      modifiedAt: f.modifiedTime ?? undefined,
      link: f.webViewLink ?? undefined,
    }));
}

export async function pollGoogleFolder(): Promise<FileAlert[]> {
  const store = loadStore();
  if (!store.google?.access_token || !config.google.folderId) {
    return [];
  }

  const files = await listFolderFiles(store.google, config.google.folderId);
  const newAlerts: FileAlert[] = [];

  for (const file of files) {
    if (markSeen(store, { id: file.id, name: file.name, provider: "google" })) {
      newAlerts.push(file);
    }
  }

  saveStore(store);
  return newAlerts;
}

export async function handleGoogleWebhook(
  headers: Record<string, string | string[] | undefined>,
): Promise<void> {
  const state = String(headers["x-goog-resource-state"] ?? "");
  if (state === "sync") {
    console.log("[google] Webhook sync (channel verified)");
    return;
  }

  if (state !== "change" && state !== "update") {
    console.log(`[google] Ignoring webhook state: ${state}`);
    return;
  }

  console.log("[google] Change notification — scanning folder");
  const newFiles = await pollGoogleFolder();
  if (newFiles.length > 0) {
    await sendFileAlerts(newFiles);
  }
}

export async function ensureGoogleWatchFresh(): Promise<void> {
  const store = loadStore();
  const watch = store.googleWatch;
  const expiresIn = watch ? watch.expiration - Date.now() : 0;

  // Renew if missing or expiring within 24h (Drive watches max ~7 days)
  if (!watch || expiresIn < 24 * 60 * 60 * 1000) {
    if (watch) await stopGoogleWatch();
    await registerGoogleWatch();
  }
}

export function googleStatus(): {
  connected: boolean;
  watchActive: boolean;
  watchExpires?: string;
  folderId?: string;
} {
  const store = loadStore();
  return {
    connected: Boolean(store.google?.access_token),
    watchActive: Boolean(store.googleWatch),
    watchExpires: store.googleWatch
      ? new Date(store.googleWatch.expiration).toISOString()
      : undefined,
    folderId: config.google.folderId,
  };
}

// Seed seen files on first connect so we don't email existing files
export async function seedGoogleSeen(): Promise<number> {
  const store = loadStore();
  if (!store.google?.access_token || !config.google.folderId) return 0;

  const files = await listFolderFiles(store.google, config.google.folderId);
  let count = 0;
  for (const file of files) {
    if (markSeen(store, { id: file.id, name: file.name, provider: "google" })) {
      count++;
    }
  }
  saveStore(store);
  return count;
}
