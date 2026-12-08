# Eki final QA report: December 2026 production bug audit

Date: 8 December 2026. The root causes and code changes are in `docs/EKI_TECHNICAL_AUDIT.md`.

**Where this was tested.** Everything below ran on a local stack:

- a throwaway Postgres database (`localhost:5544/eki_verify`)
- the backend on port 4177
- `admin-web` on port 3050
- the mobile app's web build on port 8081
- Stripe in **test mode** for card payments

Nothing ran against production. No real payment was taken, no real customer was messaged, and no production data was read or changed. Nothing has been deployed.

**How the screens and recordings were made.** They come from the mobile app's **web build**, driven by Playwright in Chromium (phone-sized window), and from the admin site. They are real runs of the app against the local backend, with no edited frames. The native iOS and Android apps were not driven for this report. See the limitations below.

**Demo accounts.** Each scenario used a demo store and demo buyer created through the real Admin API (`docs/handover/journeys/seed_audit_ui.cjs`). Some scenarios needed a fresh store because their rules are deliberately one-time: a code works once per buyer, and a reminder is never sent twice. So the store name differs between folders: "Mama Ade Kitchen 2", "Kitchen 3" and "Kitchen 4". All of them are demo stores.

## Results by issue

| # | Issue | Root cause | Solution | Files changed | Tests | Results | Evidence | Status | Resolution time |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Test payments, discount codes, order confirmation, subscription activation | Code lookup searched every store and was case-sensitive. Deal codes discounted the whole order. Demo orders weren't marked `isTest`. The checkout preview showed a campaign discount the server didn't apply (£39.36 shown, £39.78 charged). The minimum-spend error said "1500 cents" | Codes are trimmed, upper-cased and looked up in the cart's stores only. Deal codes are scoped to their products. Demo orders are `isTest` with Eki numbers. Checkout shows the server's quote for the typed code. Readable minimum-spend error | `payments.service.ts`, `paystack.service.ts`, `promos.*`, `bundles.service.ts`, `flash-sales.service.ts`, `demo-environment.service.ts`, `checkout.tsx`, `promoService.ts` | `payments-create-intent`, `promos`, `promo-product-scope` (incl. minimum-spend message), `e2e_audit` §1 (21 checks: success, decline, forged signature, duplicate webhook), `e2e_a` (subscriptions), `e2e_rd5` (Regular Delivery) | All pass. Order Eki-F07E2: £39.46 − £3.95 code + £4.27 delivery = £39.78, paid, marked demo. The checkout preview showed the same £39.78 | `evidence/eki-audit/01-test-payment/` | Fixed, verified locally | Not tracked per issue (whole audit: 7–8 Dec 2026) |
| 2 | Egusi Soup Bundle not on the storefront | The deals feed never read the `Bundle` table. Home dropped deals, and the Deals screen was unreachable. The bundle code applied store-wide | Feed reads real bundles that can actually be bought. Home Hot Deals links to Deals. Deals cards add the bundle to the cart with its code | `bundles.service.ts`, `promos.service.ts`, `deals.tsx`, `index.tsx` | `bundles`, `promos-public-deals`, `e2e_audit` §2 (9 checks) | Vendor created and published the bundle (Ground Egusi, Red Palm Oil, Ground Crayfish, Stockfish; £45.96). Buyer found it on Home and Deals and paid with demo credit | `02-product-bundles/` | Fixed, verified locally | As above |
| 3 | Abandoned-cart and reorder reminders | No safe way to trigger them on demand. Reorder could repeat per product and named one product. Admin channel results showed array indices | Admin "Send reminders now" for one demo store: real detectors and dispatch, audited, reason required. Consent and dedupe always apply. One reorder reminder per buyer per store, listing the products. Readable channel results | `demo-environment.service.ts`, `demo-environment.controller.ts`, `admin.routes.ts`, `automation.detectors.ts`, admin `demo-environments/page.tsx` | `automation-detectors`, `automation`, `e2e_audit` §3 (10 checks) | Abandoned cart: 4 sent, 2 suppressed (no marketing consent). Reorder: 11 sent, 6 suppressed. The demo buyer received both in-app. A second run sent nothing new | `03-sales-automation/` | Fixed, verified locally | As above |
| 4 | Community Buy: 22 participants vs target 20; Cow Meat Share demo; demo buyer | People who joined but never pledged were counted. The target is in shares, not people, and the goal isn't a cap (the maximum is) | Count only people with a pledged, paid, processing or failed-charge contribution. Nothing is forced. Cow Meat Share in the demo environment. Demo buyer added through the Admin path. Web says on screen that cards are added in the phone app | `community-campaigns.service.ts`, `demo-environment.service.ts`, `community-buy-payment.tsx` | `community-participant-count` (new), `e2e_audit` §4 (7 checks) | Cow Meat Share LIVE: 26 of 40 goal shares, 18 contributions, minimum 30, maximum 40. Joining without a pledge doesn't add a participant. No campaign is above its maximum | `04-community-buy/` | Count fixed and verified. The card pledge on web is limited by design (see limitations) | As above |
| 5 | Yellow Garri flash sale (6 Dec) missing | The deals feed never read the `FlashSale` table. The flash code wasn't scoped to the product | Feed lists sales that are running now (UTC instants, `startsAt ≤ now ≤ endsAt`) whose product is published and in stock and whose code is on | `flash-sales.service.ts`, `deals.tsx`, `index.tsx` | `flash-sales`, `promos-public-deals`, `e2e_audit` §5 (11 checks: `+01:00` input, scheduled, ended, sold out, switched off, start passing) | Vendor view shows Yellow Garri Active and Red Palm Oil Scheduled. Buyer found and bought Yellow Garri: order Eki-10F87, £6.79 + £4.27 = £11.06 | `05-flash-sales/` | Fixed, verified locally. The production record still needs a read-only look | As above |
| 6 | 12 inactive customers vs 3 recipients | The app built the audience from the first 20 buyers. Insights counted all buyers with different statuses. Consent exclusions were silent | The server resolves the audience from every buyer, with the same rule as Insights. Before sending, the screen shows matched, will receive and left out with reasons. After sending it shows sent, already had it and not sent. The send is audited. Consent is never bypassed | `vendor-offer-audience.service.ts` (new), `messages.service.ts`, `vendors-analytics.service.ts`, `vendors-buyers.controller.ts`, `vendors.routes.ts`, `send-offer.tsx`, `analytics.tsx`, `marketingService.ts` | `vendor-offer-audience` (new), `messages-service`, `e2e_audit` §6 (7 checks) | UI: Insights 15 inactive = 15 matched, 9 will receive, 6 left out (no marketing consent), 9 sent. API journey: segment 12, eligible 9, excluded 3 (no consent), sent 9, failed 0 | `06-inactive-customer-targeting/` | Fixed, verified locally | As above |

## Overall results

| Check | Result |
|---|---|
| Backend unit and integration suite (`env -u DATABASE_URL npx vitest run`) | **228 files, 3,547 tests passed, 0 failed** |
| Mobile type check (`npx tsc --noEmit`) | Clean |
| Admin site type check and `next build` | Clean, compiled successfully |
| `e2e_audit.cjs`: the six issues through the real API, real database and Stripe test mode | **70 passed, 0 failed** (`docs/handover/journeys/e2e_audit.results.json`) |
| `e2e_demo.cjs`: demo environments | **56 passed, 0 failed**, after updating two checks that pre-dated the bundle and flash-sale codes the demo now creates |
| `e2e_a.cjs`: subscription screens and activation | **29 passed, 0 failed** |
| `e2e_rd5.cjs`: Regular Delivery | **20 passed, 0 failed** |
| `e2e_hold.cjs`: Community Buy card hold harness | **Not completed.** See below |

## Recordings

| Requested recording | File(s) |
|---|---|
| 1. Test payment and order confirmation | `01-test-payment/recording-1-test-payment-and-order-confirmation.webm`, `recording-1b-vendor-receives-order.webm` |
| 2. Egusi Soup Bundle published, appearing and bought | `02-product-bundles/recording-2a-vendor-publishes-egusi-soup-bundle.webm`, `recording-2b-buyer-finds-and-buys-egusi-soup-bundle.webm` |
| 3. Abandoned-cart reminder triggered and delivered | `03-sales-automation/recording-3a-buyer-leaves-basket.webm`, `recording-3b-admin-sends-reminders-now.webm`, `recording-3c-buyer-receives-reminders.webm` |
| 4. Reorder reminder triggered and delivered | Same run as 3: one "Send reminders now" runs both reminder types. `recording-3b` shows the reorder results row and `recording-3c` shows "Time to reorder?" arriving. There is no separate file |
| 5. Community Buy participation | `04-community-buy/recording-5-community-buy-participation-cow-meat-share.webm`. Discover, detail, choose shares, review and consent, payment screen. It stops at adding a card on web (see limitations) |
| 6. Cow Meat Share campaign | `04-community-buy/recording-6-cow-meat-share-organiser-view.webm`, plus recording 5 from the buyer side |
| 7. Yellow Garri flash sale on the buyer storefront | `05-flash-sales/recording-7a-vendor-flash-sale-status.webm`, `recording-7b-buyer-sees-and-buys-yellow-garri-flash-sale.webm` |
| 8. Inactive-customer targeting and recipient breakdown | `06-inactive-customer-targeting/recording-8-inactive-customer-targeting-and-recipient-breakdown.webm` |

Each folder also has vendor-side (or admin- or organiser-side) and buyer-side screenshots, named in the order of the flow. Demo accounts use `example.test` addresses. No passwords, keys or real customer data appear.

## Known limitations and remaining work

1. **Card payments in the web build.** The web build has no card sheet, so card checkout and the Community Buy card pledge can't be shown there. The payment screen now says so on screen instead of hanging on "Saving card...".
   - The web recordings pay with demo credit.
   - Card payment, decline and webhooks were verified with Stripe test events in `e2e_audit.cjs` §1.
   - A native run needs a device or simulator build (see the manual checks below).
2. **`e2e_hold.cjs` (Community Buy card holds) was not completed.**
   - With `COMMUNITY_BUY_INDIVIDUAL_DELIVERY_ENABLED` off (the default), it stops at campaign creation, because it uses home delivery.
   - With the flag on locally, it reached "buyer joins" and failed: the backend tried to use Stripe connected account `acct_harness`, which doesn't exist on the test account.
   - The script expects a helper that strips the connected-account header from the backend's Stripe calls. That helper isn't in either repository.
   - The hold code was not changed by this audit.
3. **Production records not yet inspected.** I did not read production data. To confirm the cause on the live records, someone signed in to production Admin should check, read-only:
   - who owns the Egusi Soup Bundle and the Yellow Garri flash sale, and whether that vendor is a demo (`isTest`) account, since demo deals are hidden from real buyers and the reverse;
   - the flash sale's start and end times, whether it is switched on, and the product's stock and status;
   - which campaign shows 22 of 20, and its contributions by status.
4. **Push in demo.** Demo buyers have no device tokens, so push shows "failed (no push tokens)" while in-app delivery succeeds. Real buyers with the app installed get push.
5. **Seen but not changed:**
   - The organiser name shows "Demo" on demo campaigns.
   - Deals lists other local demo stores to demo buyers. This is expected: demo buyers see the whole demo world.
   - `.env` public URLs point at the old `culinarytales.app` domain. This is project configuration.

## Deployment

Not deployed. Each release needs the owner's explicit approval.

1. **Backend** (`fix/storefront-deals-and-offer-audience`).
   - No migrations and no new environment variables.
   - Older app builds keep working:
     - `sendVendorOffer` still accepts a `buyerIds` list and checks it the same way.
     - The deals feed only adds fields.
2. **Admin site:** deploy after the backend, because "Send reminders now" calls the new endpoint.
3. **Mobile:** the changes are JavaScript only, so they can ship as an OTA update after the backend.

- **Workers:** no new workers. Reminders run on the existing automation scheduler. "Send reminders now" calls the same code on request.
- **Migrations:** none.
- **Environment variables:** none added. `COMMUNITY_BUY_INDIVIDUAL_DELIVERY_ENABLED` is unchanged (default off).

## Safety

- The journeys refuse to run unless the database is `localhost:5544/eki_verify`. The payment journeys also refuse anything but a Stripe `sk_test_` key.
- "Send reminders now" only reaches the demo store's test recipients. It needs an admin permission, 2FA where enforced, and a reason, and it writes an audit record. It never bypasses marketing consent or dedupe.
- Offers never reach buyers without marketing consent. They are counted and shown as excluded.
- Payments are marked successful only from Stripe's signed webhook. A repeated webhook changes nothing, and a forged one is refused.
- Demo orders never touch Stripe and are left out of revenue, payouts and reports.

## Manual checks after deployment

1. Production Admin (read-only): do the checks in limitation 3. They confirm whether the Egusi bundle and the Yellow Garri sale now appear, or why not (demo vendor, dates, stock).
2. Native app, real vendor account:
   - Create a bundle and a flash sale that starts now.
   - Check both on Home → Hot Deals and on Deals, from a real buyer account.
3. Native app, test card: when the owner chooses to, follow `docs/handover/live-card-test.md`. That test moves real money, so the owner runs it.
4. Vendor Insights → "Win them back": check that matched equals the Insights inactive count, and that matched = will receive + left out.
5. Admin → Demo environments → a demo store → "Send reminders now" with a reason: check the results table and the demo buyer's notifications.
