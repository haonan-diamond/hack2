import { Dropbox, DropboxAuth } from "dropbox";
import { config } from "../config.js";
import {
  loadStore,
  saveStore,
  markSeen,
  type DropboxTokens,
} from "../store.js";
import { sendFileAlerts, type FileAlert } from "../email/sender.js";

function authClient() {
  return new DropboxAuth({
    clientId: config.dropbox.appKey!,
    clientSecret: config.dropbox.appSecret!,
  });
}

function dbxClient(tokens: DropboxTokens): Dropbox {
  return new Dropbox({
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    clientId: config.dropbox.appKey,
    clientSecret: config.dropbox.appSecret,
  });
}

export async function getDropboxAuthUrl(): Promise<string> {
  const auth = authClient();
  const url = await auth.getAuthenticationUrl(
    config.dropbox.redirectUri(),
    undefined,
    "code",
    "offline",
    undefined,
    undefined,
    true,
  );
  return String(url);
}

export async function handleDropboxCallback(code: string): Promise<void> {
  const auth = authClient();
  await auth.getAccessTokenFromCode(config.dropbox.redirectUri(), code);

  const tokens: DropboxTokens = {
    access_token: auth.getAccessToken(),
    refresh_token: auth.getRefreshToken(),
  };

  const dbx = dbxClient(tokens);
  const account = await dbx.usersGetCurrentAccount();
  tokens.account_id = account.result.account_id;

  const store = loadStore();
  store.dropbox = tokens;
  saveStore(store);
}

async function listFolderEntries(
  tokens: DropboxTokens,
  path: string,
): Promise<FileAlert[]> {
  const dbx = dbxClient(tokens);
  const res = await dbx.filesListFolder({ path, recursive: false });

  return (res.result.entries ?? [])
    .filter((e) => e[".tag"] === "file")
    .map((e) => {
      const file = e as { id: string; name: string; path_display?: string; client_modified?: string };
      return {
        provider: "dropbox" as const,
        id: file.id,
        name: file.name,
        path: file.path_display,
        modifiedAt: file.client_modified,
      };
    });
}

export async function initDropboxCursor(): Promise<void> {
  const store = loadStore();
  if (!store.dropbox?.access_token) return;

  const dbx = dbxClient(store.dropbox);
  const path = config.dropbox.folderPath;
  const res = await dbx.filesListFolderGetLatestCursor({ path, recursive: false });

  store.dropboxCursor = {
    cursor: res.result.cursor,
    folderPath: path,
  };
  saveStore(store);
  console.log(`[dropbox] Cursor initialized for ${path}`);
}

export async function pollDropboxFolder(): Promise<FileAlert[]> {
  const store = loadStore();
  if (!store.dropbox?.access_token) return [];

  const dbx = dbxClient(store.dropbox);
  const path = config.dropbox.folderPath;

  // Use cursor-based delta if available
  if (store.dropboxCursor?.cursor) {
    try {
      const res = await dbx.filesListFolderContinue({
        cursor: store.dropboxCursor.cursor,
      });

      store.dropboxCursor.cursor = res.result.cursor;
      saveStore(store);

      const newAlerts: FileAlert[] = [];
      for (const entry of res.result.entries ?? []) {
        if (entry[".tag"] !== "file") continue;
        const file = entry as { id: string; name: string; path_display?: string; client_modified?: string };
        const alert: FileAlert = {
          provider: "dropbox",
          id: file.id,
          name: file.name,
          path: file.path_display,
          modifiedAt: file.client_modified,
        };
        if (markSeen(store, { id: alert.id, name: alert.name, provider: "dropbox" })) {
          newAlerts.push(alert);
        }
      }
      saveStore(store);
      return newAlerts;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("reset")) {
        console.warn("[dropbox] Cursor reset — reinitializing");
        await initDropboxCursor();
      } else {
        throw err;
      }
    }
  }

  // Fallback: full list
  const files = await listFolderEntries(store.dropbox, path);
  const newAlerts: FileAlert[] = [];
  for (const file of files) {
    if (markSeen(store, { id: file.id, name: file.name, provider: "dropbox" })) {
      newAlerts.push(file);
    }
  }
  saveStore(store);
  return newAlerts;
}

export async function handleDropboxWebhook(accountIds: string[]): Promise<void> {
  const store = loadStore();
  const ourId = store.dropbox?.account_id;
  if (!ourId || !accountIds.includes(ourId)) {
    console.log("[dropbox] Webhook for unlinked account — ignored");
    return;
  }

  console.log("[dropbox] Change notification — scanning folder");
  const newFiles = await pollDropboxFolder();
  if (newFiles.length > 0) {
    await sendFileAlerts(newFiles);
  }
}

export async function seedDropboxSeen(): Promise<number> {
  const store = loadStore();
  if (!store.dropbox?.access_token) return 0;

  const files = await listFolderEntries(store.dropbox, config.dropbox.folderPath);
  let count = 0;
  for (const file of files) {
    if (markSeen(store, { id: file.id, name: file.name, provider: "dropbox" })) {
      count++;
    }
  }
  saveStore(store);
  await initDropboxCursor();
  return count;
}

export function dropboxStatus(): {
  connected: boolean;
  cursorReady: boolean;
  folderPath: string;
  accountId?: string;
} {
  const store = loadStore();
  return {
    connected: Boolean(store.dropbox?.access_token),
    cursorReady: Boolean(store.dropboxCursor?.cursor),
    folderPath: config.dropbox.folderPath,
    accountId: store.dropbox?.account_id,
  };
}
