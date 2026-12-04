# Print Platform

A web-to-print ordering platform: live pricing, an online designer, versioned proofs with an approval gate, print file generation, Stripe checkout and an admin production pipeline.

**Live site:** https://print-platform-phi.vercel.app

## Features

- Sign up and login, with separate customer and admin access
- Six product divisions, plus a gallery
- Live pricing with volume discount tiers at 100 and 500
- Designer (Konva) with print-area limits
- Proof versions and customer approval before production
- Print PDF and PNG generation, with CSV data merge
- Stripe checkout and receipts
- One-click reorder from the dashboard, straight to Stripe at current prices
- Admin: search and filters, Active and Archive tabs, status updates, division report, users list, product catalogue prices
- Xero-style CSV export of paid orders
- Order confirmation, proof and completion emails (Resend)

## Tech stack

Next.js (TypeScript), Supabase, Stripe, Resend, Konva, sharp, opentype.js, pdf-lib, Papa Parse, JSZip, Vercel.

## Print-file and CSV merge engine

- Print files are generated on the server (`/api/admin/orders/[id]/print-files`, Node.js runtime).
- Text is converted to SVG glyph paths with `opentype.js` using the bundled Geist font (`src/lib/fonts/Geist-Regular.ttf`), so output is consistent across environments.
- Artwork is rasterised at 300 DPI with `sharp` and placed into full-bleed PDFs with `pdf-lib`.
- CSV merge is capped at 300 rows per batch (`MAX_CSV_ROWS`) and processed in chunks of 8 to stay within Vercel time limits. Split larger datasets into several files.

## Local setup

1. Clone the repository and run `npm install`.
2. Copy `.env.example` to `.env.local` and fill in the values.
3. Run `npm run dev` and open http://localhost:3000.

Checks: `npm run build` and `npm test`.

## Environment variables

`.env.example` is the reference list. It includes the Supabase settings and:

| Name | Purpose |
|---|---|
| `STRIPE_SECRET_KEY` | Stripe API (test mode) |
| `STRIPE_WEBHOOK_SECRET` | Verifies Stripe webhooks |
| `RESEND_API_KEY` | Sends emails |
| `NEXT_PUBLIC_SITE_URL` | Public URL of the site |

Stripe webhook endpoint: `/api/webhooks/stripe`, event `checkout.session.completed`.

## Database schema

Supabase (Postgres). Key tables and columns:

| Table | Key columns | Purpose |
|---|---|---|
| `profiles` | `id`, `full_name`, `role` | Users and their role (customer or admin) |
| `products` | `id`, `name`, `slug`, `param_schema`, `active` | Parameter-driven products |
| `product_pricing` | linked to `products` | Pricing inputs per product |
| `volume_tiers` | `product_id`, `min_qty`, `discount_pct` | Volume discounts |
| `templates` | `name`, `width_mm`, `height_mm`, linked to `products` | Designer templates |
| `designs` | `id`, `user_id`, `name`, `is_approved`, `created_at`, linked to `templates` | Saved customer designs |
| `orders` | `id`, `user_id`, `order_number`, `status`, `currency`, `subtotal`, `discount_total`, `vat_total`, `total`, `customer_email`, `shipping_address`, `paid_at`, `created_at` | Orders |
| `order_items` | `order_id`, `product_id`, `design_id`, `quantity`, `unit_price`, `discount_pct`, `line_total`, `config` | Order lines and chosen configuration |
| `proofs` | `id`, `order_id`, `version`, `status` | Versioned proofs |
| `order_status_history` | written by the `orders_status_log` trigger | Pipeline audit log |
| `gallery_items` | | Gallery content |

Order pipeline: `quote` → `order` → `artwork` → `proof` → `production` → `completed`.

## Approval gate

- The admin status route refuses to move unpaid orders.
- It refuses to start production without an approved proof.
- Status changes are logged to `order_status_history` by a database trigger.

## Testing payments

Use Stripe test card `4242 4242 4242 4242`, any future expiry date and any CVC.

## Assumptions

- Currency is GBP, with 20% VAT included in prices.
- Stripe runs in test mode.
- CSV merge is capped at 300 rows.
- The Xero export uses the tax type `20% (VAT on Income)`.
- Konva was chosen for the canvas designer.
- Orientation is derived rather than chosen separately.
- Resend's free sender only delivers to the account owner's address. Other recipients need a verified domain.

## Known limitations

- Uploaded artwork files are not rendered by the print engine.
- With a saved design attached, proofs and print files use the template's size, even if a different size was ordered.
- Some older test proofs show boxes instead of text. They were generated before a font fix.
