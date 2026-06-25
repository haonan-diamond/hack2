# FolderPulse

**OAuth → real webhooks (push) + poll fallback → email alerts** when new files land in a Dropbox or Google Drive folder.

Built for hackathon demos but wired like a small production service: official APIs, token refresh, webhook verification, and a dashboard to connect accounts.

## Architecture

```
┌─────────────┐     OAuth      ┌──────────────┐
│ Google Drive│◄──────────────►│  FolderPulse │
│   Dropbox   │                │   (Express)  │
└──────┬──────┘                └──────┬───────┘
       │ webhooks (push)              │ SMTP / Resend
       │ + poll fallback              ▼
       └──────────────────────►  📧 Email alert
```

| Provider | Auth | Change detection | Notes |
|----------|------|------------------|-------|
| **Google Drive** | OAuth 2.0 | `files.watch` push webhook + 60s poll | Watches a folder ID; renews channel before expiry |
| **Dropbox** | OAuth 2.0 | App webhook + cursor delta + poll | GET challenge verification; delta via `list_folder/continue` |

## Quick start

### 1. Install

```bash
npm install
cp .env.example .env
# Edit .env with your credentials
```

### 2. Expose localhost (required for OAuth callbacks + webhooks)

```bash
ngrok http 3847
```

Set `BASE_URL` in `.env` to the ngrok `https://…` URL.

### 3. Configure email

**Option A — SMTP** (Gmail app password, Mailgun, etc.):

```env
ALERT_TO=you@example.com
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=you@gmail.com
SMTP_PASS=your-app-password
SMTP_FROM=FolderPulse <you@gmail.com>
```

**Option B — [Resend](https://resend.com)**:

```env
ALERT_TO=you@example.com
RESEND_API_KEY=re_xxxx
SMTP_FROM=FolderPulse <onboarding@resend.dev>
```

### 4. Google Drive setup

1. [Google Cloud Console](https://console.cloud.google.com/) → APIs & Services → Enable **Google Drive API**
2. Create **OAuth 2.0 Client** (Web application)
3. Authorized redirect URI: `https://YOUR-NGROK/auth/google/callback`
4. Copy Client ID / Secret → `.env`
5. Set `GOOGLE_FOLDER_ID` from the folder URL: `drive.google.com/drive/folders/FOLDER_ID`

Push notifications use the same public URL — no extra webhook registration in Google Console.

### 5. Dropbox setup

1. [Dropbox App Console](https://www.dropbox.com/developers/apps) → Create app (scoped access, Full Dropbox or App folder)
2. Permissions: `files.metadata.read`, `files.content.read`
3. Redirect URI: `https://YOUR-NGROK/auth/dropbox/callback`
4. **Webhooks** tab → URI: `https://YOUR-NGROK/webhooks/dropbox`
5. Copy App key / secret → `.env`
6. Set `DROPBOX_FOLDER_PATH` (e.g. `/inbox`) — folder must exist

### 6. Run

```bash
npm run dev
```

Open the dashboard at `BASE_URL`, connect providers, hit **Send test email**, then drop a file in the watched folder.

## API endpoints

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/` | Dashboard |
| `GET` | `/health` | Health check |
| `GET` | `/auth/google` | Start Google OAuth |
| `GET` | `/auth/dropbox` | Start Dropbox OAuth |
| `POST` | `/webhooks/google` | Google Drive push notifications |
| `GET/POST` | `/webhooks/dropbox` | Dropbox verification + notifications |
| `POST` | `/webhooks/poll` | Manual poll cycle |
| `POST` | `/webhooks/test-email` | Send test alert |

## How it works

1. **Connect** — OAuth stores refresh tokens in `data/store.json` (local, gitignored).
2. **Seed** — Existing files are marked “seen” so you only get alerts for *new* uploads.
3. **Push** — Google sends change pings to `/webhooks/google`; Dropbox sends account IDs to `/webhooks/dropbox`.
4. **Poll** — Every 60s (configurable), scans both providers as a safety net.
5. **Alert** — New files trigger an HTML email listing source, name, modified time, and link.

## Demo script (2 min)

1. Start server + ngrok, configure `.env`
2. Open dashboard → **Connect Google** (or Dropbox)
3. **Send test email** — proves the bot works
4. Upload a file to the watched folder
5. Within seconds (webhook) or ≤60s (poll), email arrives
6. Show webhook logs in terminal + dashboard status

## Production notes

- Replace JSON file store with Redis/Postgres for multi-instance deploys
- Google watches expire (~7 days max) — auto-renewal runs every 6h
- Use HTTPS everywhere; webhook URLs must be publicly reachable
- For Google shared drives, ensure the OAuth user has access to `GOOGLE_FOLDER_ID`

## License

MIT
