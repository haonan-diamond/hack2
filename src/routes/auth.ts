import { Router } from "express";
import {
  getGoogleAuthUrl,
  handleGoogleCallback,
  registerGoogleWatch,
  seedGoogleSeen,
  googleStatus,
} from "../providers/google.js";
import {
  getDropboxAuthUrl,
  handleDropboxCallback,
  seedDropboxSeen,
  dropboxStatus,
} from "../providers/dropbox.js";
import { googleConfigured, dropboxConfigured } from "../config.js";

export const authRouter = Router();

authRouter.get("/google", (_req, res) => {
  if (!googleConfigured()) {
    res.status(400).send("Google OAuth not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.");
    return;
  }
  res.redirect(getGoogleAuthUrl());
});

authRouter.get("/google/callback", async (req, res) => {
  const code = req.query.code as string | undefined;
  if (!code) {
    res.status(400).send("Missing code");
    return;
  }

  try {
    await handleGoogleCallback(code);
    const seeded = await seedGoogleSeen();
    await registerGoogleWatch();
    res.send(`
      <html><body style="font-family:system-ui;padding:2rem">
        <h2>✅ Google Drive connected</h2>
        <p>Marked ${seeded} existing file(s) as seen (no alert). New uploads will trigger email.</p>
        <p><a href="/">← Dashboard</a></p>
      </body></html>
    `);
  } catch (err) {
    console.error("[auth] Google callback error:", err);
    res.status(500).send(`OAuth failed: ${err instanceof Error ? err.message : err}`);
  }
});

authRouter.get("/dropbox", async (_req, res) => {
  if (!dropboxConfigured()) {
    res.status(400).send("Dropbox OAuth not configured. Set DROPBOX_APP_KEY and DROPBOX_APP_SECRET.");
    return;
  }
  res.redirect(await getDropboxAuthUrl());
});

authRouter.get("/dropbox/callback", async (req, res) => {
  const code = req.query.code as string | undefined;
  if (!code) {
    res.status(400).send("Missing code");
    return;
  }

  try {
    await handleDropboxCallback(code);
    const seeded = await seedDropboxSeen();
    res.send(`
      <html><body style="font-family:system-ui;padding:2rem">
        <h2>✅ Dropbox connected</h2>
        <p>Marked ${seeded} existing file(s) as seen. Webhook + polling active for new files.</p>
        <p><a href="/">← Dashboard</a></p>
      </body></html>
    `);
  } catch (err) {
    console.error("[auth] Dropbox callback error:", err);
    res.status(500).send(`OAuth failed: ${err instanceof Error ? err.message : err}`);
  }
});

authRouter.get("/status", (_req, res) => {
  res.json({
    google: googleStatus(),
    dropbox: dropboxStatus(),
  });
});
