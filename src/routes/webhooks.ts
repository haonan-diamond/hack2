import { Router } from "express";
import {
  processGoogleWebhook,
  processDropboxWebhook,
  runPollCycle,
} from "../watcher/index.js";
import { registerGoogleWatch, ensureGoogleWatchFresh } from "../providers/google.js";
import { initDropboxCursor } from "../providers/dropbox.js";
import { sendFileAlerts, type FileAlert } from "../email/sender.js";
import { config, emailConfigured } from "../config.js";

export const webhookRouter = Router();

// Google Drive push notifications
webhookRouter.post("/google", async (req, res) => {
  // Always respond quickly — Google expects 200 within seconds
  res.status(200).send();

  processGoogleWebhook(req.headers).catch((err) =>
    console.error("[webhook] Google handler error:", err),
  );
});

// Dropbox webhook verification (GET) + notifications (POST)
webhookRouter.get("/dropbox", (req, res) => {
  const challenge = req.query.challenge as string | undefined;
  if (challenge) {
    res.setHeader("Content-Type", "text/plain");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(challenge);
    console.log("[dropbox] Webhook verified");
    return;
  }
  res.status(400).send("Missing challenge");
});

webhookRouter.post("/dropbox", (req, res) => {
  res.status(200).send();

  processDropboxWebhook(req.body).catch((err) =>
    console.error("[webhook] Dropbox handler error:", err),
  );
});

// Manual triggers for demo / debugging
webhookRouter.post("/poll", async (_req, res) => {
  try {
    await runPollCycle();
    res.json({ ok: true, message: "Poll cycle complete" });
  } catch (err) {
    res.status(500).json({ ok: false, error: String(err) });
  }
});

webhookRouter.post("/register-watch", async (_req, res) => {
  try {
    await ensureGoogleWatchFresh();
    await initDropboxCursor();
    const watch = await registerGoogleWatch();
    res.json({ ok: true, watch });
  } catch (err) {
    res.status(500).json({ ok: false, error: String(err) });
  }
});

webhookRouter.post("/test-email", async (_req, res) => {
  if (!emailConfigured()) {
    res.status(400).json({ ok: false, error: "Email not configured" });
    return;
  }

  const sample: FileAlert[] = [
    {
      provider: "google",
      id: "test-1",
      name: "demo-report.pdf",
      modifiedAt: new Date().toISOString(),
      link: "https://drive.google.com",
    },
  ];

  try {
    await sendFileAlerts(sample);
    res.json({ ok: true, sentTo: config.alertTo });
  } catch (err) {
    res.status(500).json({ ok: false, error: String(err) });
  }
});
