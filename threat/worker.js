const GENERATED_WIDTH = 900;
const GENERATED_HEIGHT = 1200;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "POST" && url.pathname === "/webhooks/threat") {
      return json(await handleThreatWebhook(request, env));
    }

    const statusMatch = url.pathname.match(/^\/api\/threats\/([^/]+)$/);
    if (request.method === "GET" && statusMatch) {
      const status = await getThreatStatus(env, decodeURIComponent(statusMatch[1]));
      if (!status) return json({ ok: false, error: "Threat has no ingested photo" }, 404);
      return json({ ok: true, status });
    }

    const clickMatch = url.pathname.match(/^\/api\/threats\/([^/]+)\/6h-passed$/);
    if (request.method === "POST" && clickMatch) {
      const status = await advanceThreat(env, decodeURIComponent(clickMatch[1]));
      if (!status) return json({ ok: false, error: "Threat has no ingested photo" }, 404);
      return json({ ok: true, status });
    }

    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/warning" || url.pathname.startsWith("/warning/"))) {
      return html(warningHtml());
    }

    return json({ ok: false, error: "Not found" }, 404);
  },
};

async function handleThreatWebhook(request, env) {
  const body = await readBody(request);
  const threatId = stringValue(body.threatId) || stringValue(body.id) || "anonymous";
  const sourcePhotoName =
    stringValue(body.sourcePhotoName) ||
    stringValue(body.name) ||
    stringValue(body.filename) ||
    `webhook-photo-${threatId}`;
  const sourcePhotoUrl =
    stringValue(body.sourcePhotoUrl) ||
    stringValue(body.photoUrl) ||
    stringValue(body.url);

  const now = new Date().toISOString();
  const threat = {
    threatId,
    sourcePhoto: {
      url: sourcePhotoUrl,
      name: sourcePhotoName,
      ingestedAt: now,
    },
    versions: [
      {
        version: 0,
        fatnessMultiplier: 1,
        url: sourcePhotoUrl || generatedPhotoUrl(threatId, sourcePhotoName, 0),
        name: sourcePhotoName,
        createdAt: now,
        source: "webhook",
      },
    ],
    currentVersion: 0,
    buttonClickCount: 0,
    updatedAt: now,
  };

  await saveThreat(env, threat);
  const status = await createAndSwitchToNextVersion(env, threat);
  return { ok: true, status };
}

async function advanceThreat(env, threatId) {
  const threat = await loadThreat(env, threatId);
  if (!threat) return null;

  const nextVersion = threat.currentVersion + 1;
  if (!threat.versions[nextVersion]) {
    await createAndSwitchToNextVersion(env, threat);
  } else {
    threat.currentVersion = nextVersion;
    threat.buttonClickCount += 1;
    threat.updatedAt = new Date().toISOString();
    await saveThreat(env, threat);
  }

  return toStatus(await loadThreat(env, threatId));
}

async function createAndSwitchToNextVersion(env, threat) {
  const nextVersion = threat.currentVersion + 1;
  const now = new Date().toISOString();
  const generated = await stubFatterPhotoSubagent(threat, nextVersion);

  threat.versions.push({
    version: nextVersion,
    fatnessMultiplier: Number((1 + nextVersion * 0.1).toFixed(2)),
    url: generated.url,
    name: generated.name,
    createdAt: now,
    source: "subagent",
  });
  threat.currentVersion = nextVersion;
  threat.updatedAt = now;

  await saveThreat(env, threat);
  return toStatus(threat);
}

async function stubFatterPhotoSubagent(threat, nextVersion) {
  const sourceUrl = threat.sourcePhoto.url;
  const url = sourceUrl
    ? appendVersionQuery(sourceUrl, threat.threatId, nextVersion)
    : generatedPhotoUrl(threat.threatId, threat.sourcePhoto.name, nextVersion);

  return {
    url,
    name: `${threat.sourcePhoto.name} +${nextVersion * 10}%`,
  };
}

async function getThreatStatus(env, threatId) {
  const threat = await loadThreat(env, threatId);
  return threat ? toStatus(threat) : null;
}

async function loadThreat(env, threatId) {
  const raw = await env.THREAT_PHOTOS.get(threatKey(threatId));
  return raw ? JSON.parse(raw) : null;
}

async function saveThreat(env, threat) {
  await env.THREAT_PHOTOS.put(threatKey(threat.threatId), JSON.stringify(threat));
}

function toStatus(threat) {
  const current = threat.versions[threat.currentVersion];
  return {
    threatId: threat.threatId,
    sourcePhotoName: threat.sourcePhoto.name,
    currentVersion: threat.currentVersion,
    nextVersion: threat.currentVersion + 1,
    buttonClickCount: threat.buttonClickCount,
    fatnessMultiplier: current.fatnessMultiplier,
    currentPhotoUrl: current.url,
    currentPhotoName: current.name,
    versionCount: threat.versions.length,
    versions: threat.versions,
    updatedAt: threat.updatedAt,
  };
}

async function readBody(request) {
  const contentType = request.headers.get("content-type") || "";
  if (contentType.includes("application/json")) return await request.json();
  if (contentType.includes("application/x-www-form-urlencoded") || contentType.includes("multipart/form-data")) {
    return Object.fromEntries(await request.formData());
  }
  return {};
}

function appendVersionQuery(sourceUrl, threatId, version) {
  const separator = sourceUrl.includes("?") ? "&" : "?";
  const fatness = Number((1 + version * 0.1).toFixed(2));
  return `${sourceUrl}${separator}threat=${encodeURIComponent(threatId)}&version=${version}&fatness=${fatness}`;
}

function generatedPhotoUrl(threatId, sourcePhotoName, version) {
  const seed = encodeURIComponent(`${threatId}-${sourcePhotoName}-fatter-${version}`);
  return `https://picsum.photos/seed/${seed}/${GENERATED_WIDTH}/${GENERATED_HEIGHT}?version=${version}`;
}

function threatKey(threatId) {
  const normalized = String(threatId).trim();
  if (!normalized) throw new Error("Threat id is required");
  return `threat:${normalized}`;
}

function stringValue(value) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function json(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

function html(body) {
  return new Response(body, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

function warningHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Warning</title>
<style>
  :root { --warn: #ffb302; --danger: #ff3b30; --bg: #0e0e11; --panel: #15151a; --line: #2a2a32; }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: radial-gradient(circle at 50% -10%, #24242b, var(--bg)); color: #f5f5f7; font: 16px/1.5 -apple-system, "Segoe UI", system-ui, sans-serif; padding: 24px; }
  .card { width: 100%; max-width: 440px; background: var(--panel); border: 1px solid #26262e; border-radius: 18px; padding: 26px; text-align: center; box-shadow: 0 24px 60px rgba(0,0,0,.5); }
  .badge { display: inline-flex; align-items: center; gap: 8px; background: rgba(255,179,2,.12); color: var(--warn); border: 1px solid rgba(255,179,2,.35); padding: 6px 14px; border-radius: 999px; font-weight: 700; font-size: 13px; letter-spacing: .3px; }
  h1 { font-size: 20px; margin: 18px 0 6px; }
  .sub { color: #a1a1aa; font-size: 14px; margin: 0 0 22px; }
  .frame { position: relative; margin: 0 auto 10px; width: min(100%, 260px); aspect-ratio: 3 / 4; border-radius: 16px; overflow: hidden; background: #222; border: 1px solid var(--line); }
  .frame img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .caption { font-size: 12px; color: #71717a; margin: 0 0 4px; }
  .level { font-size: 13px; color: var(--danger); font-weight: 700; margin: 0 0 20px; }
  button { width: 100%; padding: 14px 18px; background: var(--warn); color: #1a1200; border: none; border-radius: 12px; font-size: 15px; font-weight: 800; cursor: pointer; transition: transform .1s ease, filter .15s ease; }
  button:hover { filter: brightness(1.06); }
  button:active { transform: scale(.98); }
  button:disabled { cursor: wait; filter: grayscale(.4); }
  .id { margin-top: 16px; font-size: 11px; color: #52525b; }
  .error { color: #ff8a80; font-size: 13px; min-height: 20px; margin-top: 12px; }
</style>
</head>
<body>
  <div class="card">
    <span class="badge">WARNING</span>
    <h1>Every 6 hours, the last photo gets 10% fatter.</h1>
    <p class="sub">Webhook photo in. Subagent fattens it. Each click switches to the next photo.</p>
    <div class="frame"><img id="photo" alt="the current threat photo" /></div>
    <p class="caption" id="caption">current photo</p>
    <p class="level" id="level"></p>
    <button id="passed">6h passed</button>
    <p class="error" id="error"></p>
    <p class="id" id="idLabel"></p>
  </div>
<script>
  const params = new URLSearchParams(location.search);
  const pathId = (location.pathname.match(/\\/warning\\/(.+)$/) || [])[1];
  const id = params.get("id") || (pathId && decodeURIComponent(pathId)) || "anonymous";
  const photo = document.getElementById("photo");
  const button = document.getElementById("passed");
  const error = document.getElementById("error");
  document.getElementById("idLabel").textContent = "id: " + id;
  function fallbackStatus() {
    return { threatId: id, currentVersion: 0, fatnessMultiplier: 1, currentPhotoUrl: "https://picsum.photos/seed/" + encodeURIComponent(id) + "/900/1200", currentPhotoName: "demo photo", buttonClickCount: 0, versionCount: 1 };
  }
  function render(status) {
    photo.src = status.currentPhotoUrl;
    document.getElementById("caption").textContent = status.currentPhotoName;
    document.getElementById("level").textContent = status.currentVersion === 0 ? "Current size: baseline" : "Current size: " + Math.round(status.fatnessMultiplier * 100) + "% of original";
  }
  async function loadStatus() {
    const response = await fetch("/api/threats/" + encodeURIComponent(id));
    if (response.status === 404) { render(fallbackStatus()); return; }
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.error || response.statusText);
    render(data.status);
  }
  button.addEventListener("click", async () => {
    button.disabled = true;
    error.textContent = "";
    try {
      const response = await fetch("/api/threats/" + encodeURIComponent(id) + "/6h-passed", { method: "POST" });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || response.statusText);
      render(data.status);
    } catch (err) {
      error.textContent = String(err.message || err);
    } finally {
      button.disabled = false;
    }
  });
  loadStatus().catch((err) => { error.textContent = String(err.message || err); render(fallbackStatus()); });
</script>
</body>
</html>`;
}
