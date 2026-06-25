import nodemailer from "nodemailer";
import { config, requireEmailConfig } from "../config.js";

export interface FileAlert {
  provider: "google" | "dropbox";
  name: string;
  id: string;
  path?: string;
  modifiedAt?: string;
  link?: string;
}

function buildHtml(alerts: FileAlert[]): string {
  const rows = alerts
    .map(
      (a) => `
    <tr>
      <td style="padding:8px;border:1px solid #ddd">${a.provider === "google" ? "Google Drive" : "Dropbox"}</td>
      <td style="padding:8px;border:1px solid #ddd"><strong>${escapeHtml(a.name)}</strong></td>
      <td style="padding:8px;border:1px solid #ddd">${a.modifiedAt ?? "—"}</td>
      <td style="padding:8px;border:1px solid #ddd">${a.link ? `<a href="${escapeHtml(a.link)}">Open</a>` : "—"}</td>
    </tr>`,
    )
    .join("");

  return `
<!DOCTYPE html>
<html>
<body style="font-family:system-ui,sans-serif;color:#111">
  <h2>📁 New file(s) in watched folder</h2>
  <p>FolderPulse detected ${alerts.length} new file${alerts.length === 1 ? "" : "s"}:</p>
  <table style="border-collapse:collapse;width:100%;max-width:640px">
    <thead>
      <tr style="background:#f4f4f5">
        <th style="padding:8px;border:1px solid #ddd;text-align:left">Source</th>
        <th style="padding:8px;border:1px solid #ddd;text-align:left">File</th>
        <th style="padding:8px;border:1px solid #ddd;text-align:left">Modified</th>
        <th style="padding:8px;border:1px solid #ddd;text-align:left">Link</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
  <p style="color:#666;font-size:12px;margin-top:24px">Sent by FolderPulse</p>
</body>
</html>`;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function sendViaResend(alerts: FileAlert[]): Promise<void> {
  const subject = `[FolderPulse] ${alerts.length} new file${alerts.length === 1 ? "" : "s"}`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: config.smtp.from,
      to: [config.alertTo],
      subject,
      html: buildHtml(alerts),
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Resend error ${res.status}: ${body}`);
  }
}

async function sendViaSmtp(alerts: FileAlert[]): Promise<void> {
  const transporter = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.port === 465,
    auth: config.smtp.user
      ? { user: config.smtp.user, pass: config.smtp.pass }
      : undefined,
  });

  const subject = `[FolderPulse] ${alerts.length} new file${alerts.length === 1 ? "" : "s"}`;
  await transporter.sendMail({
    from: config.smtp.from,
    to: config.alertTo,
    subject,
    html: buildHtml(alerts),
    text: alerts.map((a) => `${a.provider}: ${a.name} ${a.link ?? ""}`).join("\n"),
  });
}

export async function sendFileAlerts(alerts: FileAlert[]): Promise<void> {
  if (alerts.length === 0) return;
  requireEmailConfig();

  if (config.resendApiKey) {
    await sendViaResend(alerts);
  } else {
    await sendViaSmtp(alerts);
  }

  console.log(`[email] Sent alert for ${alerts.length} file(s) → ${config.alertTo}`);
}
