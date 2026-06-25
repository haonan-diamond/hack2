import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { renderInvoiceEmail } from "./template.js";
import type { Client, Invoice, Photographer } from "./types.js";

/**
 * Writes one standalone HTML file per escalation level so you can open them in
 * a browser and review the email UI without sending anything.
 *
 *   npm run invoice:preview
 *
 * The embedded image is a throwaway placeholder that visibly widens per level —
 * purely to show the layout. In production it's replaced by the real (fattened)
 * photo the teammate's engine produces, delivered inline via `cid:`.
 */

const photographer: Photographer = {
  business: "Matt Rivera Wedding Photography",
  name: "Matt",
  replyTo: "matt@example.com",
};

const client: Client = { name: "Jordan Avery", email: "jordan@example.com" };

const invoice: Invoice = {
  number: "INV-2026-014",
  amount: 3200,
  currency: "USD",
  description: "Wedding photography — full day + edited gallery",
  dueDate: "Jul 9, 2026",
  payUrl: "https://pay.example.com/inv/2026-014",
};

/** Placeholder couple that stretches wider as the level climbs (preview only). */
function placeholder(level: number): string {
  const stretch = 1 + level * 0.18;
  const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="536" height="320" viewBox="0 0 536 320">
  <rect width="536" height="320" fill="#cfe8ff"/>
  <rect y="240" width="536" height="80" fill="#9bbf7a"/>
  <g transform="translate(268 160) scale(${stretch} 1) translate(-268 -160)">
    ${couple(200, 150)}
    ${couple(336, 150)}
  </g>
  <text x="268" y="44" text-anchor="middle" font-family="Georgia, serif"
        font-size="26" fill="#3a3a3a">The Happy Couple</text>
</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function couple(cx: number, cy: number): string {
  return `
  <ellipse cx="${cx}" cy="${cy + 70}" rx="44" ry="78" fill="#fff"/>
  <circle cx="${cx}" cy="${cy}" r="40" fill="#f4c8a0"/>
  <path d="M ${cx - 40} ${cy - 14} A 40 40 0 0 1 ${cx + 40} ${cy - 14} Z" fill="#3a2a1a"/>
  <circle cx="${cx - 14}" cy="${cy + 2}" r="4.5" fill="#222"/>
  <circle cx="${cx + 14}" cy="${cy + 2}" r="4.5" fill="#222"/>
  <path d="M ${cx - 16} ${cy + 18} Q ${cx} ${cy + 32} ${cx + 16} ${cy + 18}"
        stroke="#a33" stroke-width="3" fill="none"/>`;
}

const here = dirname(fileURLToPath(import.meta.url));
for (let level = 0; level <= 3; level++) {
  const html = renderInvoiceEmail({
    photographer,
    client,
    invoice,
    level,
    imageSrc: placeholder(level),
    nextImageSrc: placeholder(level + 1),
  });
  const out = join(here, `preview-level-${level}.html`);
  writeFileSync(out, html, "utf8");
  console.log(`wrote ${out}`);
}
console.log("\nOpen the files above in a browser to review the email UI.");
