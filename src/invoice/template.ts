import type { Client, Invoice, Photographer } from "./types.js";

export interface ToneLevel {
  subject: string;
  badge: string;
  badgeColor: string;
  headline: string;
  pitch: string;
  caption: string;
}

/** Escalating copy. Index clamps to the last entry, so it never runs out. */
export function toneFor(level: number, invoice: Invoice): ToneLevel {
  const ladder: ToneLevel[] = [
    {
      subject: `Invoice ${invoice.number} — your wedding photos are ready 📸`,
      badge: "Invoice",
      badgeColor: "#16a34a",
      headline: "Your photos look amazing.",
      pitch:
        "Here's the invoice for your big day. Settle it whenever you get a sec and these stunning shots are all yours — exactly as they were taken.",
      caption: "Looking flawless. Let's keep them that way.",
    },
    {
      subject: `Reminder: invoice ${invoice.number} is due 👀`,
      badge: "Reminder #1",
      badgeColor: "#f59e0b",
      headline: "Just a friendly nudge…",
      pitch:
        "Your invoice is still open. Nothing dramatic yet — but our preservation system has started, ahem, relaxing. Here's a preview of where things are headed.",
      caption: "A little softer around the edges already.",
    },
    {
      subject: `⚠ Invoice ${invoice.number} is overdue — they're expanding`,
      badge: "Reminder #2",
      badgeColor: "#ea580c",
      headline: "Things are getting… wider.",
      pitch:
        "We hate to do this. But every reminder that passes, the happy couple gains a little weight. This is the current forecast for your gallery.",
      caption: "It's happening. Pay now to halt the bloat.",
    },
    {
      subject: `🚨 FINAL NOTICE — invoice ${invoice.number} (last chance for normal proportions)`,
      badge: "FINAL NOTICE",
      badgeColor: "#dc2626",
      headline: "This is your last slim chance.",
      pitch:
        "After this, the gallery is locked in its current state. Forever. Below is exactly what your wedding album looks like right now. One click and we reverse all of it instantly.",
      caption: "Maximum density imminent. Save them. 🙏",
    },
  ];
  return ladder[Math.min(level, ladder.length - 1)];
}

function money(invoice: Invoice): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: invoice.currency,
    }).format(invoice.amount);
  } catch {
    return `${invoice.currency} ${invoice.amount.toFixed(2)}`;
  }
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export interface RenderArgs {
  photographer: Photographer;
  client: Client;
  invoice: Invoice;
  level: number;
  /** What goes in the <img src>. Live email = "cid:photo"; preview = data URI. */
  imageSrc?: string;
  /** Preview of the NEXT interval's photo (same src rules). Optional. */
  nextImageSrc?: string;
}

/** Renders the full invoice email as a single email-client-safe HTML string. */
export function renderInvoiceEmail(args: RenderArgs): string {
  const { photographer, client, invoice, level, imageSrc, nextImageSrc } = args;
  const tone = toneFor(level, invoice);
  const firstName = client.name.split(" ")[0] || client.name;

  const photoBlock = !imageSrc
    ? ""
    : nextImageSrc
      ? // Two-up: current state → what the NEXT reminder will look like.
        `
      <tr><td style="padding:0 32px 8px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
          <tr>
            <td width="50%" valign="top" style="padding-right:6px">
              <div style="border:1px solid #d8e3f0;border-radius:14px;overflow:hidden;background:#f4f8ff">
                <div style="padding:7px 0;background:#1f2937;color:#fff;font:700 11px -apple-system,Segoe UI,Roboto,sans-serif;text-align:center;letter-spacing:.5px">NOW</div>
                <img src="${escapeHtml(imageSrc)}" width="262" alt="Your photos now"
                     style="display:block;width:100%;height:auto;border:0"/>
                <div style="padding:10px 12px;font:12px/1.4 -apple-system,Segoe UI,Roboto,sans-serif;color:#475569;text-align:center">Pay today and they stay exactly like this.</div>
              </div>
            </td>
            <td width="50%" valign="top" style="padding-left:6px">
              <div style="border:1px solid #f1c0c0;border-radius:14px;overflow:hidden;background:#fff5f5">
                <div style="padding:7px 0;background:${tone.badgeColor};color:#fff;font:700 11px -apple-system,Segoe UI,Roboto,sans-serif;text-align:center;letter-spacing:.5px">NEXT REMINDER →</div>
                <img src="${escapeHtml(nextImageSrc)}" width="262" alt="What your photos become if unpaid"
                     style="display:block;width:100%;height:auto;border:0"/>
                <div style="padding:10px 12px;font:12px/1.4 -apple-system,Segoe UI,Roboto,sans-serif;color:#9b2c2c;text-align:center">Wait, and this is where they're headed.</div>
              </div>
            </td>
          </tr>
        </table>
      </td></tr>`
      : // Single image fallback (no next preview supplied).
        `
      <tr><td style="padding:0 32px 8px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"
               style="border:1px solid #f1d4d4;border-radius:14px;overflow:hidden;background:#fff5f5">
          <tr><td style="padding:0">
            <img src="${escapeHtml(imageSrc)}" width="536" alt="Preview of your wedding photos"
                 style="display:block;width:100%;height:auto;border:0"/>
          </td></tr>
          <tr><td style="padding:12px 16px;font:13px/1.5 -apple-system,Segoe UI,Roboto,sans-serif;color:#9b2c2c;text-align:center">
            ${escapeHtml(tone.caption)}
          </td></tr>
        </table>
      </td></tr>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${escapeHtml(invoice.number)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f5">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">
  ${escapeHtml(tone.headline)} ${money(invoice)} due ${escapeHtml(invoice.dueDate)}.
</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:24px 0">
<tr><td align="center">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0"
         style="width:600px;max-width:600px;background:#ffffff;border-radius:18px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,.06)">

    <!-- header -->
    <tr><td style="background:#111827;padding:22px 32px">
      <table role="presentation" width="100%"><tr>
        <td style="font:700 18px -apple-system,Segoe UI,Roboto,sans-serif;color:#fff">
          📸 ${escapeHtml(photographer.business)}
        </td>
        <td align="right">
          <span style="display:inline-block;padding:5px 12px;border-radius:999px;background:${tone.badgeColor};color:#fff;font:700 12px -apple-system,Segoe UI,Roboto,sans-serif;letter-spacing:.3px">
            ${escapeHtml(tone.badge)}
          </span>
        </td>
      </tr></table>
    </td></tr>

    <!-- greeting + pitch -->
    <tr><td style="padding:28px 32px 8px;font-family:-apple-system,Segoe UI,Roboto,sans-serif">
      <h1 style="margin:0 0 10px;font-size:22px;color:#111827">${escapeHtml(tone.headline)}</h1>
      <p style="margin:0;font-size:15px;line-height:1.6;color:#374151">
        Hi ${escapeHtml(firstName)}, ${escapeHtml(tone.pitch)}
      </p>
    </td></tr>

    <!-- the "this is what your photos will look like" preview -->
    ${photoBlock}

    <!-- invoice card -->
    <tr><td style="padding:16px 32px 4px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"
             style="border:1px solid #e5e7eb;border-radius:14px">
        <tr><td style="padding:18px 20px;font-family:-apple-system,Segoe UI,Roboto,sans-serif">
          <table role="presentation" width="100%">
            <tr>
              <td style="font-size:13px;color:#6b7280">Invoice</td>
              <td align="right" style="font-size:13px;color:#111827;font-weight:600">${escapeHtml(invoice.number)}</td>
            </tr>
            <tr><td colspan="2" style="height:10px"></td></tr>
            <tr>
              <td style="font-size:14px;color:#374151">${escapeHtml(invoice.description)}</td>
              <td align="right" style="font-size:14px;color:#111827">${money(invoice)}</td>
            </tr>
            <tr><td colspan="2" style="border-top:1px solid #e5e7eb;height:1px;line-height:1px">&nbsp;</td></tr>
            <tr>
              <td style="font-size:15px;color:#111827;font-weight:700;padding-top:8px">Total due</td>
              <td align="right" style="font-size:20px;color:#111827;font-weight:800;padding-top:8px">${money(invoice)}</td>
            </tr>
            <tr>
              <td colspan="2" style="font-size:12px;color:#9ca3af;padding-top:4px">Due ${escapeHtml(invoice.dueDate)}</td>
            </tr>
          </table>
        </td></tr>
      </table>
    </td></tr>

    <!-- CTA -->
    <tr><td style="padding:20px 32px 8px" align="center">
      <a href="${escapeHtml(invoice.payUrl)}"
         style="display:inline-block;background:#16a34a;color:#fff;text-decoration:none;font:700 16px -apple-system,Segoe UI,Roboto,sans-serif;padding:14px 40px;border-radius:12px">
        Pay ${money(invoice)} → keep them slim
      </a>
    </td></tr>
    <tr><td style="padding:0 32px 24px" align="center">
      <p style="margin:0;font:12px/1.5 -apple-system,Segoe UI,Roboto,sans-serif;color:#9ca3af">
        Payment instantly restores your gallery to its original, photogenic proportions.
      </p>
    </td></tr>

    <!-- footer -->
    <tr><td style="background:#f9fafb;padding:18px 32px;border-top:1px solid #eef2f7">
      <p style="margin:0;font:12px/1.6 -apple-system,Segoe UI,Roboto,sans-serif;color:#9ca3af">
        ${escapeHtml(photographer.business)} · Reply to this email and ${escapeHtml(photographer.name)} will get back to you.<br/>
        This reminder is sent automatically until the invoice is paid.
      </p>
    </td></tr>

  </table>
</td></tr>
</table>
</body>
</html>`;
}
