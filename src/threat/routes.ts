import { Router } from "express";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  advanceThreatPhotoAfterButtonClick,
  createNextThreatPhotoVersion,
  enhanceCurrentThreatPhoto,
  getThreatPhotoStatus,
  ingestThreatPhotoFromWebhook,
  listThreatPhotoStatuses,
} from "./index.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const WARNING_HTML_PATHS = [
  join(__dirname, "warning.html"),
  join(process.cwd(), "src", "threat", "warning.html"),
];

export const threatRouter = Router();

function stringFromBody(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function threatIdFromRequest(req: { body?: unknown; params?: { id?: string } }): string {
  const body = req.body && typeof req.body === "object" ? req.body as Record<string, unknown> : {};
  return (
    stringFromBody(req.params?.id) ??
    stringFromBody(body.threatId) ??
    stringFromBody(body.id) ??
    "anonymous"
  );
}

function sourcePhotoNameFromRequest(body: Record<string, unknown>, threatId: string): string {
  return (
    stringFromBody(body.sourcePhotoName) ??
    stringFromBody(body.name) ??
    stringFromBody(body.filename) ??
    `webhook-photo-${threatId}`
  );
}

function sourcePhotoUrlFromRequest(body: Record<string, unknown>): string | undefined {
  return (
    stringFromBody(body.sourcePhotoUrl) ??
    stringFromBody(body.photoUrl) ??
    stringFromBody(body.url)
  );
}

threatRouter.post("/webhooks/threat", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body as Record<string, unknown> : {};
  const threatId = threatIdFromRequest(req);

  try {
    ingestThreatPhotoFromWebhook({
      threatId,
      sourcePhotoName: sourcePhotoNameFromRequest(body, threatId),
      sourcePhotoUrl: sourcePhotoUrlFromRequest(body),
    });
    const status = await createNextThreatPhotoVersion(threatId);
    res.json({ ok: true, status });
  } catch (err) {
    res.status(400).json({ ok: false, error: String(err) });
  }
});

threatRouter.get("/api/threats", (_req, res) => {
  res.json({ ok: true, threats: listThreatPhotoStatuses() });
});

threatRouter.get("/api/threats/:id", (req, res) => {
  try {
    res.json({ ok: true, status: getThreatPhotoStatus(req.params.id) });
  } catch (err) {
    res.status(404).json({ ok: false, error: String(err) });
  }
});

threatRouter.post("/api/threats/:id/6h-passed", async (req, res) => {
  try {
    const status = await advanceThreatPhotoAfterButtonClick(req.params.id);
    res.json({ ok: true, status });
  } catch (err) {
    res.status(404).json({ ok: false, error: String(err) });
  }
});

threatRouter.post("/api/threats/:id/enchance", async (req, res) => {
  try {
    const status = await enhanceCurrentThreatPhoto(req.params.id);
    res.json({ ok: true, status });
  } catch (err) {
    res.status(404).json({ ok: false, error: String(err) });
  }
});

const warningHandler = (_req: unknown, res: { type: (value: string) => { send: (body: string) => void } }) => {
  const warningHtmlPath = WARNING_HTML_PATHS.find((path) => existsSync(path));
  if (!warningHtmlPath) {
    throw new Error("Missing threat warning HTML");
  }
  res.type("html").send(readFileSync(warningHtmlPath, "utf8"));
};

threatRouter.get("/warning", warningHandler);
threatRouter.get("/warning/:id", warningHandler);
