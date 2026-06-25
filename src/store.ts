import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, "..", "data");
const STORE_PATH = join(DATA_DIR, "store.json");

export interface GoogleTokens {
  access_token: string;
  refresh_token?: string;
  expiry_date?: number;
  scope?: string;
}

export interface DropboxTokens {
  access_token: string;
  refresh_token?: string;
  account_id?: string;
}

export interface GoogleWatch {
  channelId: string;
  resourceId: string;
  expiration: number;
  folderId: string;
}

export interface DropboxCursor {
  cursor: string;
  folderPath: string;
}

export interface SeenFile {
  id: string;
  name: string;
  provider: "google" | "dropbox";
  seenAt: string;
}

export interface Store {
  google?: GoogleTokens;
  dropbox?: DropboxTokens;
  googleWatch?: GoogleWatch;
  dropboxCursor?: DropboxCursor;
  seenFiles: SeenFile[];
  lastAlertAt?: string;
}

function defaultStore(): Store {
  return { seenFiles: [] };
}

export function loadStore(): Store {
  if (!existsSync(STORE_PATH)) {
    return defaultStore();
  }
  try {
    const raw = readFileSync(STORE_PATH, "utf8");
    return { ...defaultStore(), ...JSON.parse(raw) };
  } catch {
    return defaultStore();
  }
}

export function saveStore(store: Store): void {
  if (!existsSync(DATA_DIR)) {
    mkdirSync(DATA_DIR, { recursive: true });
  }
  writeFileSync(STORE_PATH, JSON.stringify(store, null, 2));
}

export function markSeen(
  store: Store,
  file: Omit<SeenFile, "seenAt">,
): boolean {
  if (store.seenFiles.some((f) => f.id === file.id && f.provider === file.provider)) {
    return false;
  }
  store.seenFiles.push({ ...file, seenAt: new Date().toISOString() });
  // Keep last 500 entries
  if (store.seenFiles.length > 500) {
    store.seenFiles = store.seenFiles.slice(-500);
  }
  return true;
}
