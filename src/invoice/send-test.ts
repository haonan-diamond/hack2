import sharp from "sharp";
import { sendInvoiceEmail } from "./email.js";
import type { Invoice, Photographer } from "./types.js";

/**
 * One-off test harness. Sends the escalating invoice email to a list of
 * inboxes so the team can eyeball the real thing in Gmail.
 *
 *   node --env-file=.env --import tsx src/invoice/send-test.ts
 *
 * The attached photo is a throwaway raster placeholder (the real fattening
 * engine is a teammate's module). Level 2 = the "they're expanding" version.
 */

const RECIPIENTS = [
  "fbserg@gmail.com",
  "kaikimto@gmail.com",
  "rah.park.contact@gmail.com",
  "chnhz1997@gmail.com",
  "haonanchen1997@gmail.com",
  "sevalos2020@gmail.com",
];

const LEVEL = 2;

const photographer: Photographer = {
  business: "Matt Rivera Wedding Photography",
  name: "Matt",
  replyTo: "matt@example.com",
};

const invoice: Invoice = {
  number: "INV-2026-014",
  amount: 3200,
  currency: "USD",
  description: "Wedding photography — full day + edited gallery",
  dueDate: "Jul 9, 2026",
  payUrl: "https://pay.example.com/inv/2026-014",
};

/** Rasterize a stretched-couple placeholder to PNG so it renders inline. */
async function placeholderPng(level: number): Promise<Buffer> {
  const stretch = 1 + level * 0.18;
  const person = (cx: number, cy: number) => `
    <ellipse cx="${cx}" cy="${cy + 70}" rx="44" ry="78" fill="#fff"/>
    <circle cx="${cx}" cy="${cy}" r="40" fill="#f4c8a0"/>
    <path d="M ${cx - 40} ${cy - 14} A 40 40 0 0 1 ${cx + 40} ${cy - 14} Z" fill="#3a2a1a"/>
    <circle cx="${cx - 14}" cy="${cy + 2}" r="4.5" fill="#222"/>
    <circle cx="${cx + 14}" cy="${cy + 2}" r="4.5" fill="#222"/>
    <path d="M ${cx - 16} ${cy + 18} Q ${cx} ${cy + 32} ${cx + 16} ${cy + 18}" stroke="#a33" stroke-width="3" fill="none"/>`;
  const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="536" height="320" viewBox="0 0 536 320">
  <rect width="536" height="320" fill="#cfe8ff"/>
  <rect y="240" width="536" height="80" fill="#9bbf7a"/>
  <g transform="translate(268 160) scale(${stretch} 1) translate(-268 -160)">
    ${person(200, 150)}${person(336, 150)}
  </g>
  <text x="268" y="44" text-anchor="middle" font-family="Georgia, serif" font-size="26" fill="#3a3a3a">The Happy Couple</text>
</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function main() {
  const photo = {
    content: await placeholderPng(LEVEL),
    filename: "your-wedding-photos.png",
    contentType: "image/png",
  };
  const nextPhoto = {
    content: await placeholderPng(LEVEL + 1),
    filename: "your-wedding-photos-next.png",
    contentType: "image/png",
  };

  for (const email of RECIPIENTS) {
    try {
      const res = await sendInvoiceEmail({
        photographer,
        client: { name: email.split("@")[0], email },
        invoice,
        photo,
        nextPhoto,
        level: LEVEL,
      });
      console.log(`✓ ${email}  →  id=${res.id || "(none)"}`);
    } catch (err) {
      console.log(`✗ ${email}  →  ${(err as Error).message}`);
    }
    await new Promise((r) => setTimeout(r, 600)); // stay under rate limit
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
