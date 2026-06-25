# Project Notes

## Concept

This is a payment reminder page for a wedding photographer who wants to get paid before releasing the final gallery.

The page should not feel hostile. It should feel premium, direct, and client-facing: a polished final-gallery hold page with a clear payment action.

Current public copy direction:

- "Payment clears the gallery."
- "Final gallery pending"
- "A finished wedding set is ready. The preview keeps moving until the invoice is settled."
- Primary control remains: "6h passed"
- Secondary action: "Pay invoice"

## Behavior

- A webhook push ingests a photo for a client/gallery id.
- The system creates the next photo version, currently represented by a deterministic placeholder/subagent stub.
- Every click on "6h passed" advances to the next photo.
- The page should visually switch to the next photo after each click.
- Internally, this still uses the older `threat` naming in code and routes, but the visible product language should be wedding/payment/gallery oriented.

## Live Deployment

- Live page: `https://paid.serg.lol/warning/demo`
- Cloudflare Worker directory: `threat/`
- Worker name: `paid-threat`
- Custom domain: `paid.serg.lol`
- KV binding: `THREAT_PHOTOS`
- Latest verified Worker version from this session: `3bdc1345-967e-4621-b420-fdc5c6a736ed`

## API Contract

Webhook ingest:

```http
POST /webhooks/threat
Content-Type: application/json
```

Accepted body fields:

- `threatId` or `id`: client/gallery id
- `sourcePhotoName`, `name`, or `filename`: photo name
- `sourcePhotoUrl`, `photoUrl`, or `url`: source image URL

Status:

```http
GET /api/threats/:id
```

Advance button:

```http
POST /api/threats/:id/6h-passed
```

## Verification Already Done

- `npm run typecheck` passed.
- `npm run build` passed.
- `npx wrangler deploy --dry-run` passed.
- `npx wrangler deploy` succeeded for `paid.serg.lol`.
- Live page returned the new payment/gallery copy.
- Live `6h passed` API advanced the demo state.

## Commits From This Session

- `e3eb6fe Add threat photo state module`
- `0c62dfc Deploy threat warning worker`
- `04c6d6b Redesign payment gallery hold page`
