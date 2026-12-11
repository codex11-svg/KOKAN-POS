# Kokan POS demo report

## Summary

The app now has a local demo entry path that does not require a Supabase account. Demo records live in a separate `kokan-pos-demo` IndexedDB database, demo activity never syncs to a cloud store, and the demo can be restored to its original sample data from the top bar.

This update adds 50 guided owner workflows to the POS, alongside the local demo environment. The playbooks guide owners through existing operational tools; they are not 50 new transaction engines or automated accounting features.

## New owner workflows

The owner-only **Growth workflows** workspace contains 50 guided routines. Each has three steps, a link to the relevant POS area, a daily/weekly/monthly completion cycle, store-specific local progress, search and category/status filters, and CSV progress export. Completing or skipping a routine is optional; the UI has no streaks or pressure prompts.

### Daily control

1. Open the day with a till check.
2. Review items at risk of selling out.
3. Check device and sync readiness.
4. Review customer balances due.
5. Compare yesterday's sales mix.
6. Capture every shop expense.
7. Confirm shift coverage.
8. Prepare today's fast movers.
9. Spot-check today's receipts.
10. Close and reconcile the cash drawer.

### Inventory and buying

11. Build a demand-based buying list.
12. Count high-velocity shelf stock.
13. Fill barcode gaps in the catalog.
14. Review products with thin margins.
15. Decide what to do with quiet stock.
16. Group replenishment by supplier.
17. Receive and verify a supplier delivery.
18. Review stock adjustments for patterns.
19. Clean up product categories and units.
20. Review the cash tied up in stock.

### Customer growth

21. Recognize regular customers.
22. Plan respectful khata follow-ups.
23. Find customers who have not returned.
24. Improve customer record quality.
25. Prepare a regular customer's usual basket.
26. Check concentration of outstanding credit.
27. Improve customer identification at checkout.
28. Reconcile khata collections.
29. Choose one service improvement from feedback.
30. Make customer receipts easy to retrieve.

### Revenue and margin

31. Compare sales with the previous month.
32. Review estimated gross profit.
33. Audit discounts and their effect.
34. Understand average ticket size.
35. Align staffing with busy hours.
36. Review payment method mix.
37. Find changes in operating expenses.
38. Decide where shelf space earns its keep.
39. Review returns and refund reasons.
40. Export a monthly owner review.

### Team and safeguards

41. Review who can access owner tools.
42. Review staff hours before payroll.
43. Confirm hourly rates are current.
44. Refresh cashier operating guidance.
45. Check return handling is consistent.
46. Investigate recurring cash variances.
47. Review enabled shop features.
48. Export a local operations backup.
49. Verify shop and payment details.
50. Complete a monthly operations close.

## Demo access

- Open the app and choose **Explore the local demo store**.
- Sign in with one of these sample staff accounts:
  - Owner: **Asha Sawant / 0427**
  - Cashier: **Ravi Patil / 1234**
  - Admin: **Meera Kulkarni / 2345**
- The **DEMO · LOCAL ONLY** badge distinguishes the demo from a connected store.
- Use **Reset** in the badge and confirm **Reset demo** to discard local demo changes and reseed the sample data. This only deletes the dedicated demo database.
- **Exit** leaves demo mode. Demo mode is remembered across reloads on that browser.

## 50-capability checklist

### Cashier and checkout

1. Staff sign-in with an individual PIN.
2. Temporary lockout after repeated incorrect PIN attempts.
3. Product catalog search.
4. Barcode entry through the scanner/search workflow.
5. Camera-based barcode scanning.
6. Product category filters.
7. Favorite products.
8. Recently used products.
9. On-hand stock visibility in the catalog.
10. Quantity validation against available stock.
11. Locally persisted active ticket.
12. Park and resume in-progress tickets.
13. Sale discounts.
14. Quick cash tender, change calculation, and locally saved offline sales.

### Customers and payments

15. Find customer profiles by name or phone.
16. Attach a customer to a sale.
17. Show customer balances due.
18. Charge a sale to customer khata.
19. Record customer balance payments.
20. Review customer purchase history.
21. Repeat a previous customer basket.
22. Generate a UPI QR for the configured shop UPI ID and sale amount.
23. Download or share PDF receipts.
24. Print thermal receipts and open a receipt message for WhatsApp.

### Owner and administration

25. Protect owner tools behind a separate PIN.
26. View sales and shop performance KPIs.
27. Review sales trends.
28. Browse recent transactions and receipts.
29. Surface low-stock items and customer dues.
30. Apply price and margin safeguards in product management.
31. Enable or disable supported app features.
32. Export owner insights and print a closing report.

### Inventory and procurement

33. Create and edit products.
34. Maintain barcode, category, and unit details.
35. Record stock adjustments with a reason.
36. Export a stock-count sheet.
37. Identify low-stock items.
38. Forecast replenishment with configurable stock-cover targets.
39. Record supplier purchases and update cost and stock.
40. Draft restock purchase rounds and export restock data.

### Team and shop operations

41. Record categorized expenses and payment mode.
42. Process a return against an original receipt with quantity validation.
43. Track return stock and profit reversals.
44. Close cash and review expected-versus-counted variance.
45. Assign owner, admin, and cashier roles.
46. Maintain individual staff PINs and active status.
47. Record staff clock-ins.
48. Record clock-outs and shift durations.
49. Set hourly rates and estimate gross pay.
50. Export attendance data.

## Checkout improvements in this branch

This feature batch adds distinct name-based product icons, whole-card add behavior, visible price/unit/stock, in-cart quantity badges with tile-level decrement, category counts, owner-controlled category reordering persisted per store, a favorites/top-sellers row, and a persisted compact-grid toggle. Search recognizes common Marathi/Hindi aliases, and a no-result quick-create path opens the product editor with the search term prefilled behind the owner PIN.

Measured products open a quantity sheet with common weights; custom one-off items can be entered with a name, price, quantity, and unit without changing catalog stock. Cart lines support item notes/modifiers. Checkout also has inline customer creation and balance display, a demo-only staff switcher that requires the next employee's PIN, cashier discounts capped at 5% until owner tools are unlocked, and F9/Cmd+Enter payment shortcuts. The camera scanner uses a local ZXing decoder for browsers without the native BarcodeDetector API, prefers the phone's rear camera, can remain open for continuous scans, and uses device vibration where supported. It displays explicit secure-context, permission, missing-camera, and in-use errors; closing the scanner stops its camera stream. Camera video is processed locally and not uploaded. Demo fixture writes now use idempotent IndexedDB `put`/`bulkPut` operations.

Inventory now accepts validated CSV imports, updates matching products by barcode, and provides an import template. Customer checkout creation selects the new customer immediately; customers with a balance and valid phone number have a prefilled WhatsApp reminder link. Staff check-in disables browser password autofill for the PIN and includes an on-screen keypad.

Settings now includes a live offline/sync queue viewer with each mutation's timestamp, payload size, and retry state. Its device-local simulation switch pauses app sync for a connected store without modifying the browser's actual network state; demo records remain explicitly local-only.

Owner insights now include a 24-hour sales heatmap for the selected period, and hourly totals are included in the CSV export. Owner/Admin PIN checks now accept any active owner or admin account instead of depending on which account happens to appear first in local storage.

The latest completion pass adds split-tender checkout, counter/takeaway/dine-in order types with daily tokens, an opened `/customer-display` window synced through `BroadcastChannel`, loyalty points earned from completed tickets, active staff restoration across reloads, dark/high-contrast themes, English/Marathi/Hindi preference state, and password-encrypted local backup/restore. A Supabase workflow migration and matching `platform-api` mapping are included for split tenders, order metadata, expiry dates, and loyalty fields.

This batch includes split tender, order types/tokens, customer display, loyalty, theme/language preferences, active-shift restoration, and encrypted backup/restore. Remaining work includes KOT status controls, receipt photo capture, blind shift-count inputs, immutable audit events, conflict-resolution diffs, configurable receipt templates, and regional label translation. Other listed workflows were already present in the prior batch (for example returns, purchase entry, low-stock filters, QR checkout, and receipt search).

## Demo test results

| Check | Result |
| --- | --- |
| Enter demo without cloud sign-in | Pass |
| Reload restores demo mode and returns to demo staff sign-in | Pass |
| Seeded data after reset | Pass: 13 products, 4 customers, 50 invoices, 12 operations, 3 staff, 3 shifts |
| Owner sign-in and app area smoke checks | Pass: checkout, admin, inventory, customers, reports, operations, team, settings |
| Cash sale with browser offline | Pass: receipt saved locally; milk stock changed from 24 to 23 |
| Offline status indicator | Pass: “Offline demo · local only”; returns to demo-local status online |
| Reset confirmation and fixture restoration | Pass: reset returned to staff sign-in; stock restored to 24; IndexedDB counts matched the seed |
| Owner workflow workspace | Pass: 50 cards across five groups; search, cadence filters, module links, completion and progress export available |
| Workflow completion across reload | Pass: progress persists per store and cadence; reopening a workflow clears its current-cycle completion |
| Demo reset with workflow progress | Pass: reset removes demo workflow progress and reseeds the isolated demo database |
| Main owner dashboard integration | Pass: live stock, khata, sales, and connection checks deep-link into the corresponding POS workspaces |
| Marathi alias search | Pass: `kanda` returns loose onions without unrelated alias matches |
| Measured quantity | Pass: 250 g adds as 0.25 kg; local sale reduced loose-onion stock by 0.25 kg |
| Custom item and line note | Pass: quantity, price, and note appeared on the ticket; cash sale saved locally without changing catalog stock for the custom line |
| Quick-add customer | Pass: customer was added from checkout and became available in the customer selector |
| Quick-create product | Pass: owner PIN was required and the searched product name was prefilled in the editor |
| Demo role switch | Pass: owner shift ended, cashier PIN was required, and Ravi signed in with cashier permissions |
| Staff PIN keypad and autofill | Pass: all 10 digit buttons were visible, keypad entry filled the PIN, and the PIN input used `autocomplete="off"` |
| Offline/sync queue viewer | Pass: live queue listed 26 demo mutations with timestamp, UTF-8 payload sizes, and explicit local-only status |
| Simulate offline control | Pass: status changed to offline without altering the browser network; demo remained local-only |
| Hourly sales heatmap | Pass: reports displayed all 24 hourly buckets with period-specific sales values |
| Owner tools PIN after reset | Pass: owner PIN unlocked reports after demo data reset |
| Owner category reorder | Pass: moved Grocery ahead of Dairy, reload retained the order, then restored defaults after demo verification |
| Split-tender sale | Pass: ₹60 cash + ₹50 UPI completed exactly against a ₹110 ticket and saved `Split tender` |
| Takeaway token | Pass: Takeaway order type showed a live token and was retained with the completed invoice |
| Customer display | Pass: `/customer-display` route compiled and the POS exposes a dual-screen launch button |
| Theme and language preference | Pass: dark mode and Marathi preference persisted as local UI state |
| Encrypted backup controls | Pass: Settings exposes password-protected backup download and restore controls |
| Cashier discount limit | Pass: cashier sees only the 5% preset; manager unlock exposes higher limits |
| Keyboard checkout | Pass: F9 opened cash payment; fixed tender chips and change calculation were available |
| CSV catalog import | Pass: quoted product names imported with stock, prices, unit, category, and barcode |
| Khata reminders | Pass: due customers with phone numbers receive prefilled WhatsApp links |
| Reset after browser tests | Pass: confirmation restored the isolated demo and returned to staff check-in without a seeding error |
| Camera scanner permission handling | Pass: browser smoke test simulated denied permission; clear recovery guidance appeared and closing the modal succeeded |
| Phone camera barcode decode and product add | Not physically device-tested: requires HTTPS and camera permission on a phone; integrated browser had no usable camera feed |
| Cloud sync in demo mode | Disabled by design |
| `npm run typecheck` | Pass |
| `npm run lint` | Pass |
| `npm run build` | Pass |
| `git diff --check` | Pass |
| Production build smoke test | Pass: homepage returned HTTP 200; `/api/health` returned `{"ok":true}` |
| Vercel production deployment | Pass: branch deployment ready; `/api/health` returned `{"ok":true}` |

UPI demo checkout generates a payment QR; it does not verify or collect money from a real payment provider. Demo transactions and attendance remain on the current device and are not production records.

The latest branch deployment is live at [feature-collection-demo-report.vercel.app](https://feature-collection-demo-report.vercel.app). Supabase migration and edge-function source updates are included in the pushed branch, but applying them to production requires a Supabase access token or dashboard session.
