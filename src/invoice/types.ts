export interface Client {
  name: string;
  email: string;
}

export interface Invoice {
  /** Human-friendly invoice number, e.g. "INV-2026-014" */
  number: string;
  /** Amount due in whole currency units (e.g. dollars) */
  amount: number;
  currency: string; // "USD"
  /** What the shoot was for */
  description: string;
  /** ISO date or friendly string */
  dueDate: string;
  /** Link to the hosted pay page (Stripe, etc.) */
  payUrl: string;
}

export interface Photographer {
  business: string; // "Matt Rivera Wedding Photography"
  name: string; // "Matt"
  replyTo?: string;
}

/**
 * A ready-to-embed image, produced elsewhere (the fattening engine is a
 * teammate's module). We just take the bytes and drop them in the email.
 */
export interface Photo {
  content: Buffer;
  filename: string; // "your-photos.jpg"
  contentType?: string; // "image/jpeg"
}

export interface SendInvoiceOptions {
  photographer: Photographer;
  client: Client;
  invoice: Invoice;
  /** The (already-fattened) preview image to embed. Optional. */
  photo?: Photo;
  /** Preview of the NEXT interval's photo — "this is what's coming". Optional. */
  nextPhoto?: Photo;
  /** 0 = first send; each bump escalates the tone + the "weight gain". */
  level: number;
}
