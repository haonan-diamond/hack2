import { Resend } from "resend";
import { config } from "../config.js";
import { renderInvoiceEmail, toneFor } from "./template.js";
import type { SendInvoiceOptions } from "./types.js";

const PHOTO_CID = "wedding-photo";
const NEXT_PHOTO_CID = "wedding-photo-next";

export interface SendResult {
  id: string;
  subject: string;
  level: number;
}

/**
 * Renders the escalating invoice email and sends it through Resend, embedding
 * the (teammate-supplied) preview photo inline via a `cid:` reference so it
 * shows up in the body — not just as a download.
 */
export async function sendInvoiceEmail(
  opts: SendInvoiceOptions,
): Promise<SendResult> {
  if (!config.resendApiKey) {
    throw new Error("RESEND_API_KEY is not set — cannot send invoice email");
  }

  const { client, invoice, photographer, photo, nextPhoto, level } = opts;
  const tone = toneFor(level, invoice);

  const html = renderInvoiceEmail({
    photographer,
    client,
    invoice,
    level,
    imageSrc: photo ? `cid:${PHOTO_CID}` : undefined,
    nextImageSrc: photo && nextPhoto ? `cid:${NEXT_PHOTO_CID}` : undefined,
  });

  const resend = new Resend(config.resendApiKey);

  const attachments = [];
  if (photo) {
    attachments.push({
      filename: photo.filename,
      content: photo.content,
      contentType: photo.contentType ?? "image/jpeg",
      contentId: PHOTO_CID, // inline → cid:wedding-photo
    });
    if (nextPhoto) {
      attachments.push({
        filename: nextPhoto.filename,
        content: nextPhoto.content,
        contentType: nextPhoto.contentType ?? "image/jpeg",
        contentId: NEXT_PHOTO_CID, // inline → cid:wedding-photo-next
      });
    }
  }

  const { data, error } = await resend.emails.send({
    from: config.invoiceFrom,
    to: [client.email],
    replyTo: photographer.replyTo,
    subject: tone.subject,
    html,
    text: buildText(opts),
    attachments: attachments.length ? attachments : undefined,
  });

  if (error) {
    throw new Error(`Resend error: ${error.name} — ${error.message}`);
  }

  return { id: data?.id ?? "", subject: tone.subject, level };
}

function buildText(opts: SendInvoiceOptions): string {
  const { invoice, client, photographer, level } = opts;
  const tone = toneFor(level, invoice);
  const amount = `${invoice.currency} ${invoice.amount.toFixed(2)}`;
  return [
    `Hi ${client.name.split(" ")[0]},`,
    "",
    tone.pitch,
    "",
    `Invoice: ${invoice.number}`,
    `For: ${invoice.description}`,
    `Total due: ${amount}`,
    `Due: ${invoice.dueDate}`,
    "",
    `Pay now: ${invoice.payUrl}`,
    "",
    `— ${photographer.name}, ${photographer.business}`,
  ].join("\n");
}
