# KOKAN-POS

An offline-first point of sale for neighbourhood shops and eateries.

## Responsive interface

The app adapts its checkout and navigation to phones, foldables, tablets, and desktop displays. Mobile layouts account for iOS safe areas, support landscape use, and provide larger touch controls. Product and sales data remain stored locally first and sync when a connection is available. Cashiers can park and resume multiple checkout tickets, keep a device-local favorites list, quickly revisit items from recent tickets, and use cash tender shortcuts, including while offline. The inventory workspace includes a demand-based 14-day restock estimate and CSV export; reports include owner insights for sales trends, profit estimates, repeat customers, discounts, stock movement, and expenses.

## Owner and admin workspaces

The owner Reports view includes a mobile-friendly buying workbench. It uses the last 30 days of invoice quantities less recorded returns, current product stock, and the latest purchase operation per product to suggest order quantities, suppliers, and costs. Owners can adjust the cover target, date, supplier, cost, and quantities; mark lines ordered as reminders; export the current plan to CSV; and archive completed rounds. Drafts and up to 10 archived rounds are stored in browser `localStorage`, scoped by the stable store ID. These drafts are device-local; they do not create purchase records, change inventory, or sync to other devices.

The protected Inventory view includes an admin margin review. It compares recent sales and returns with catalog and latest purchase costs, lets admins set a target margin and maximum increase, and requires a preview before selected prices are updated. Price changes use the existing local product/outbox sync path. The review is guidance only and does not account for tax or local competitor pricing.

The inventory workspace also includes a stock-count CSV sheet with system quantities and blank counted, variance, and notes columns.

## Local demo mode

Choose **Explore the local demo store** from the sign-in screen to try the POS without a Supabase account. The demo uses its own browser database, includes sample products, customers, team members, 50 receipts, and shop operations, and never starts cloud sync. Demo mode is remembered across reloads until you choose **Exit demo**. Checkout and management changes made during a demo stay in that local sandbox.

Use **Reset** in the demo badge to restore the original sample data; this removes changes from the demo database on this device only. Use **Exit** to leave demo mode and return to the sign-in screen.

Demo staff logins:

- Owner: `Asha Sawant` / `0427`
- Cashier: `Ravi Patil` / `1234`
- Admin: `Meera Kulkarni` / `2345`

These PINs are for the local demo only.

## Owner growth workflows

The owner-only **Growth workflows** workspace provides 50 practical guided routines across daily controls, inventory, customer care, revenue, and team safeguards. Each routine has three steps, opens the related POS workspace, and can be marked complete for its daily, weekly, or monthly cycle. Search, filters, progress export, and per-store local progress are included. Progress is a planning aid, not a streak or a performance score.

The owner dashboard also surfaces daily checks from the live local catalog, customer balances, sales, and connection status. Each review button opens the corresponding POS workspace; nothing is changed automatically.

## Production deployment

The app is a standard Next.js deployment and can be imported into Vercel without a custom build adapter. A GitHub Actions workflow runs the typecheck, lint, and production build on pushes and pull requests.

Before enabling real shop accounts:

1. Create a Supabase project and follow [`supabase/SETUP.md`](./supabase/SETUP.md). Apply all SQL migrations and deploy the `platform-api` Edge Function with JWT verification enabled.
2. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in the hosting provider's production environment, using the names in [`.env.example`](./.env.example). Configure Supabase Auth redirect URLs for the production domain.
3. Keep `SUPABASE_SERVICE_ROLE_KEY` and other server-only credentials out of `NEXT_PUBLIC_*` variables and out of the browser bundle.
4. Run `npm ci`, `npm run typecheck`, `npm run lint`, and `npm run build`; then smoke-test owner sign-in, a local sale, sync, and `/api/health` on the deployed preview.
5. Do not use the documented demo PINs for real accounts. Demo records and workflow progress remain device-local and never sync.

The production deployment is live at [offline-first-pos-architecture.vercel.app](https://offline-first-pos-architecture.vercel.app), deployed from `main` at commit `0d8acf8`. Production homepage and `/api/health` smoke checks returned HTTP 200. The Vercel project has the required Supabase URL and publishable-key environment variables configured; the Supabase project has its migrations applied and `platform-api` deployed with JWT verification enabled.
