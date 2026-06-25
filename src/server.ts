import express from "express";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { authRouter } from "./routes/auth.js";
import { webhookRouter } from "./routes/webhooks.js";
import {
  config,
  emailConfigured,
  googleConfigured,
  dropboxConfigured,
} from "./config.js";
import { googleStatus } from "./providers/google.js";
import { dropboxStatus } from "./providers/dropbox.js";
import { getWatcherStatus } from "./watcher/index.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

export function createApp() {
  const app = express();

  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  app.get("/health", (_req, res) => {
    res.json({ ok: true, service: "folderpulse" });
  });

  app.use("/auth", authRouter);
  app.use("/webhooks", webhookRouter);

  // Standalone "warning" page — the person in the last photo gets fatter every 12h.
  // Reachable as /warning?id=x or /warning/x (the page reads the id client-side).
  const warningHandler = (_req: express.Request, res: express.Response) => {
    res.type("html").send(readFileSync(join(__dirname, "public", "warning.html"), "utf8"));
  };
  app.get("/warning", warningHandler);
  app.get("/warning/:id", warningHandler);

  app.get("/", (_req, res) => {
    const g = googleStatus();
    const d = dropboxStatus();
    const w = getWatcherStatus();

    const html = readFileSync(join(__dirname, "public", "dashboard.html"), "utf8")
      .replace("__BASE_URL__", config.baseUrl)
      .replace("__ALERT_TO__", config.alertTo ?? "(not set)")
      .replace("__EMAIL_OK__", emailConfigured() ? "yes" : "no")
      .replace("__GOOGLE_OK__", googleConfigured() ? "yes" : "no")
      .replace("__DROPBOX_OK__", dropboxConfigured() ? "yes" : "no")
      .replace("__GOOGLE_CONNECTED__", g.connected ? "Connected" : "Not connected")
      .replace("__GOOGLE_STATUS_CLASS__", g.connected ? "ok" : "no")
      .replace("__DROPBOX_CONNECTED__", d.connected ? "Connected" : "Not connected")
      .replace("__DROPBOX_STATUS_CLASS__", d.connected ? "ok" : "no")
      .replace("__EMAIL_STATUS__", emailConfigured() ? "Configured" : "Not configured")
      .replace("__EMAIL_STATUS_CLASS__", emailConfigured() ? "ok" : "no")
      .replace("__GOOGLE_FOLDER__", g.folderId ?? "—")
      .replace("__DROPBOX_FOLDER__", d.folderPath)
      .replace("__GOOGLE_WATCH__", g.watchActive ? `Active until ${g.watchExpires}` : "Not registered")
      .replace("__DROPBOX_CURSOR__", d.cursorReady ? "Ready" : "Not initialized")
      .replace("__POLLING__", w.polling ? `Every ${w.pollIntervalMs}ms` : "Off")
      .replace("__SEEN_COUNT__", String(w.seenFileCount))
      .replace("__WEBHOOK_GOOGLE__", `${config.baseUrl.replace(/\/$/, "")}/webhooks/google`)
      .replace("__WEBHOOK_DROPBOX__", `${config.baseUrl.replace(/\/$/, "")}/webhooks/dropbox`);

    res.type("html").send(html);
  });

  return app;
}
