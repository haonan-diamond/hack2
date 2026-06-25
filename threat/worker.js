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

    const enchanceMatch = url.pathname.match(/^\/api\/threats\/([^/]+)\/enchance$/);
    if (request.method === "POST" && enchanceMatch) {
      const status = await enchanceThreat(env, decodeURIComponent(enchanceMatch[1]));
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
  const threat = (await loadThreat(env, threatId)) || createDefaultThreat(threatId);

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

async function enchanceThreat(env, threatId) {
  const threat = (await loadThreat(env, threatId)) || createDefaultThreat(threatId);
  const current = threat.versions[threat.currentVersion];
  const nextVersion = threat.versions.length;
  const now = new Date().toISOString();
  const enhanced = await stubEnchancedPhotoSubagent(threat, current, nextVersion);

  threat.versions.push({
    version: nextVersion,
    fatnessMultiplier: current.fatnessMultiplier,
    url: enhanced.url,
    name: enhanced.name,
    createdAt: now,
    source: "enhance",
  });
  threat.currentVersion = nextVersion;
  threat.updatedAt = now;

  await saveThreat(env, threat);
  return toStatus(threat);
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

async function stubEnchancedPhotoSubagent(threat, current, nextVersion) {
  return {
    url: appendEnchancementQuery(current.url, threat.threatId, nextVersion),
    name: `${current.name} enhanced`,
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

function createDefaultThreat(threatId) {
  const now = new Date().toISOString();
  const sourcePhotoName = "Private gallery preview";
  const url = `https://picsum.photos/seed/${encodeURIComponent(`${threatId}-wedding`)}/900/1125`;

  return {
    threatId,
    sourcePhoto: {
      url,
      name: sourcePhotoName,
      ingestedAt: now,
    },
    versions: [
      {
        version: 0,
        fatnessMultiplier: 1,
        url,
        name: sourcePhotoName,
        createdAt: now,
        source: "webhook",
      },
    ],
    currentVersion: 0,
    buttonClickCount: 0,
    updatedAt: now,
  };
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

function appendEnchancementQuery(sourceUrl, threatId, version) {
  const separator = sourceUrl.includes("?") ? "&" : "?";
  return `${sourceUrl}${separator}threat=${encodeURIComponent(threatId)}&version=${version}&enhance=portrait-polish`;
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
<title>Final Gallery Hold</title>
<style>
  :root {
    --ink: #161616;
    --paper: #f7f7f3;
    --soft: #e9e7df;
    --muted: #706d66;
    --accent: #b84d62;
    --accent-dark: #34151d;
    --line: rgba(22, 22, 22, .16);
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    min-height: 100dvh;
    color: var(--ink);
    background:
      linear-gradient(90deg, rgba(22, 22, 22, .055) 1px, transparent 1px),
      linear-gradient(180deg, rgba(22, 22, 22, .045) 1px, transparent 1px),
      var(--paper);
    background-size: 42px 42px;
    font: 16px/1.45 ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  }
  .shell {
    width: min(1180px, calc(100% - 32px));
    min-height: 100dvh;
    margin: 0 auto;
    display: grid;
    grid-template-columns: minmax(0, 1.05fr) minmax(320px, .72fr);
    gap: clamp(22px, 4vw, 64px);
    align-items: center;
    padding: clamp(18px, 4vw, 48px) 0;
  }
  .copy {
    display: grid;
    align-content: center;
    gap: 24px;
    min-width: 0;
  }
  .label {
    width: fit-content;
    border: 1px solid var(--line);
    background: rgba(255, 255, 255, .48);
    padding: 8px 12px;
    border-radius: 999px;
    color: var(--accent-dark);
    font-size: 12px;
    font-weight: 760;
    letter-spacing: .14em;
    text-transform: uppercase;
  }
  h1 {
    max-width: 780px;
    margin: 0;
    font-size: clamp(52px, 9vw, 122px);
    line-height: .88;
    letter-spacing: -.07em;
    font-weight: 860;
  }
  .dek {
    max-width: 580px;
    margin: 0;
    color: var(--muted);
    font-size: clamp(17px, 2vw, 22px);
    line-height: 1.38;
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
  }
  button, .pay {
    min-height: 50px;
    border: 1px solid var(--ink);
    border-radius: 999px;
    padding: 0 19px;
    font: inherit;
    font-weight: 820;
    cursor: pointer;
    transition: transform .18s ease, background .18s ease, color .18s ease;
    white-space: nowrap;
  }
  button {
    background: var(--ink);
    color: var(--paper);
  }
  .pay {
    display: inline-flex;
    align-items: center;
    text-decoration: none;
    background: transparent;
    color: var(--ink);
  }
  button:hover, .pay:hover { transform: translateY(-2px); }
  button:active, .pay:active { transform: translateY(0); }
  button:disabled { cursor: wait; opacity: .68; transform: none; }
  .photo-panel {
    position: relative;
    min-width: 0;
  }
  .frame {
    position: relative;
    aspect-ratio: 4 / 5;
    overflow: hidden;
    border-radius: 28px;
    background: var(--soft);
    border: 1px solid rgba(22, 22, 22, .2);
    box-shadow: 0 34px 90px rgba(52, 21, 29, .18);
  }
  .frame::after {
    content: "";
    position: absolute;
    inset: 0;
    border: 14px solid rgba(247, 247, 243, .72);
    pointer-events: none;
  }
  .frame img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    filter: saturate(.9) contrast(1.03);
    transform: scale(1.012);
  }
  .ledger {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 16px;
    align-items: end;
    margin-top: 18px;
    color: var(--muted);
    font-size: 13px;
  }
  .ledger strong {
    display: block;
    color: var(--ink);
    font-size: 15px;
  }
  .cycle {
    color: var(--accent);
    font-weight: 820;
    text-align: right;
  }
  .error {
    min-height: 20px;
    color: var(--accent);
    font-size: 13px;
  }
  .fine {
    max-width: 48ch;
    color: var(--muted);
    font-size: 13px;
  }
  @media (prefers-reduced-motion: no-preference) {
    .copy, .photo-panel {
      animation: rise .7s cubic-bezier(.16, 1, .3, 1) both;
    }
    .photo-panel { animation-delay: .08s; }
    .frame img.changed { animation: photoSwap .42s cubic-bezier(.16, 1, .3, 1); }
  }
  @keyframes rise {
    from { opacity: 0; transform: translateY(18px); }
    to { opacity: 1; transform: translateY(0); }
  }
  @keyframes photoSwap {
    from { opacity: .38; transform: scale(1.055); }
    to { opacity: 1; transform: scale(1.012); }
  }
  @media (max-width: 760px) {
    .shell {
      width: min(100% - 28px, 520px);
      grid-template-columns: 1fr;
      align-content: start;
      padding: 18px 0 34px;
    }
    h1 { font-size: clamp(48px, 16vw, 76px); }
    .photo-panel { order: -1; }
    .frame { border-radius: 22px; }
    .controls { display: grid; grid-template-columns: 1fr; }
    button, .pay { width: 100%; justify-content: center; }
  }
</style>
</head>
<body>
  <main class="shell">
    <section class="copy" aria-labelledby="title">
      <div class="label">Final gallery pending</div>
      <h1 id="title">Payment clears the gallery.</h1>
      <p class="dek">A finished wedding set is ready. The preview keeps moving until the invoice is settled.</p>
      <div class="controls">
        <button id="passed">6h passed</button>
        <button id="enchance">enchance</button>
        <a class="pay" id="payLink" href="mailto:studio@example.com?subject=Invoice%20payment">Pay invoice</a>
      </div>
      <div class="error" id="error"></div>
      <p class="fine">Questions about payment or delivery? Reply to the original invoice email.</p>
    </section>
    <section class="photo-panel" aria-label="Gallery preview">
      <div class="frame"><img id="photo" alt="wedding gallery preview" /></div>
      <div class="ledger">
        <div>
          <strong id="caption">Private gallery preview</strong>
          <span id="idLabel"></span>
        </div>
        <div class="cycle" id="level"></div>
      </div>
    </section>
  </main>
<script>
  const params = new URLSearchParams(location.search);
  const pathId = (location.pathname.match(/\\/warning\\/(.+)$/) || [])[1];
  const id = params.get("id") || (pathId && decodeURIComponent(pathId)) || "anonymous";
  const pay = params.get("pay");
  const photo = document.getElementById("photo");
  const passedButton = document.getElementById("passed");
  const enchanceButton = document.getElementById("enchance");
  const error = document.getElementById("error");
  const payLink = document.getElementById("payLink");
  if (pay) payLink.href = pay;
  document.getElementById("idLabel").textContent = "Client file: " + id;
  function fallbackStatus() {
    return { currentVersion: 0, fatnessMultiplier: 1, currentPhotoUrl: "https://picsum.photos/seed/" + encodeURIComponent(id + "-wedding") + "/900/1125", currentPhotoName: "Private gallery preview", buttonClickCount: 0, versionCount: 1 };
  }
  function render(status) {
    photo.classList.remove("changed");
    photo.src = status.currentPhotoUrl;
    requestAnimationFrame(() => photo.classList.add("changed"));
    document.getElementById("caption").textContent = "Private gallery preview";
    document.getElementById("level").textContent = status.currentVersion === 0 ? "Cycle 0" : "Cycle " + status.currentVersion;
  }
  async function loadStatus() {
    const response = await fetch("/api/threats/" + encodeURIComponent(id));
    if (response.status === 404) { render(fallbackStatus()); return; }
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.error || response.statusText);
    render(data.status);
  }
  async function postAndRender(path, button) {
    button.disabled = true;
    error.textContent = "";
    try {
      const response = await fetch(path, { method: "POST" });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || response.statusText);
      render(data.status);
    } catch (err) {
      error.textContent = String(err.message || err);
    } finally {
      button.disabled = false;
    }
  }

  passedButton.addEventListener("click", async () => {
    await postAndRender("/api/threats/" + encodeURIComponent(id) + "/6h-passed", passedButton);
  });

  enchanceButton.addEventListener("click", async () => {
    await postAndRender("/api/threats/" + encodeURIComponent(id) + "/enchance", enchanceButton);
  });
  loadStatus().catch((err) => { error.textContent = String(err.message || err); render(fallbackStatus()); });
</script>
</body>
</html>`;
}
