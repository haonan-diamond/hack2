import { createApp } from "./server.js";
import { config, emailConfigured } from "./config.js";
import { startPoller } from "./watcher/index.js";
import { ensureGoogleWatchFresh } from "./providers/google.js";
import { initDropboxCursor } from "./providers/dropbox.js";
import { loadStore } from "./store.js";

async function main() {
  const app = createApp();

  app.listen(config.port, () => {
    console.log(`
╔══════════════════════════════════════════════════╗
║  FolderPulse — folder watch → email alerts       ║
╠══════════════════════════════════════════════════╣
║  Dashboard:  ${config.baseUrl.padEnd(33)}║
║  Port:       ${String(config.port).padEnd(33)}║
║  Email:      ${(config.alertTo ?? "NOT CONFIGURED").padEnd(33)}║
╚══════════════════════════════════════════════════╝
`);
  });

  const store = loadStore();

  if (store.google?.access_token) {
    ensureGoogleWatchFresh().catch((err) =>
      console.warn("[startup] Google watch setup:", err),
    );
  }

  if (store.dropbox?.access_token && !store.dropboxCursor) {
    initDropboxCursor().catch((err) =>
      console.warn("[startup] Dropbox cursor init:", err),
    );
  }

  startPoller();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
