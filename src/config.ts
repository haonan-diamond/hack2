function required(name: string, value: string | undefined): string {
  if (!value?.trim()) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value.trim();
}

function optional(value: string | undefined): string | undefined {
  return value?.trim() || undefined;
}

export const config = {
  port: Number(process.env.PORT ?? 3847),
  baseUrl: optional(process.env.BASE_URL) ?? `http://localhost:${process.env.PORT ?? 3847}`,

  alertTo: optional(process.env.ALERT_TO),

  smtp: {
    host: optional(process.env.SMTP_HOST),
    port: Number(process.env.SMTP_PORT ?? 587),
    user: optional(process.env.SMTP_USER),
    pass: optional(process.env.SMTP_PASS),
    from: optional(process.env.SMTP_FROM) ?? "FolderPulse <alerts@localhost>",
  },

  resendApiKey: optional(process.env.RESEND_API_KEY),

  // From address for invoice emails (verified Resend domain in prod).
  invoiceFrom:
    optional(process.env.INVOICE_FROM) ??
    optional(process.env.SMTP_FROM) ??
    "Matt's Photography <onboarding@resend.dev>",

  google: {
    clientId: optional(process.env.GOOGLE_CLIENT_ID),
    clientSecret: optional(process.env.GOOGLE_CLIENT_SECRET),
    folderId: optional(process.env.GOOGLE_FOLDER_ID),
    redirectUri: () => `${config.baseUrl.replace(/\/$/, "")}/auth/google/callback`,
    scopes: ["https://www.googleapis.com/auth/drive.readonly"],
  },

  dropbox: {
    appKey: optional(process.env.DROPBOX_APP_KEY),
    appSecret: optional(process.env.DROPBOX_APP_SECRET),
    folderPath: optional(process.env.DROPBOX_FOLDER_PATH) ?? "/inbox",
    redirectUri: () => `${config.baseUrl.replace(/\/$/, "")}/auth/dropbox/callback`,
  },

  pollIntervalMs: Number(process.env.POLL_INTERVAL_MS ?? 60_000),
};

export function emailConfigured(): boolean {
  return Boolean(config.alertTo && (config.resendApiKey || config.smtp.host));
}

export function googleConfigured(): boolean {
  return Boolean(config.google.clientId && config.google.clientSecret);
}

export function dropboxConfigured(): boolean {
  return Boolean(config.dropbox.appKey && config.dropbox.appSecret);
}

export function requireEmailConfig(): void {
  if (!config.alertTo) required("ALERT_TO", config.alertTo);
  if (!config.resendApiKey && !config.smtp.host) {
    throw new Error("Set RESEND_API_KEY or SMTP_HOST for email delivery");
  }
}
