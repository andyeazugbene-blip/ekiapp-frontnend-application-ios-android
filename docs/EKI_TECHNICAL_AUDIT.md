# Eki technical audit: payments, deals, reminders, Community Buy, flash sales and offer audiences

Date: 8 December 2026
Repositories: `ekiapp-backend-main` (branch `fix/storefront-deals-and-offer-audience`) and `ekiapp-frontnend-application-ios-android-main` (mobile app and `admin-web`).

This audit covers the six production reports. For each one it gives what was seen, how the code produced it, and what was changed. All testing ran on a local stack: a throwaway Postgres database (`localhost:5544/eki_verify`), the backend on port 4177, the admin site on 3050 and the mobile web build on 8081. Card payments used a Stripe **test** key. Nothing ran against production, no real payment was taken and no real customer was messaged.

The results and evidence are in `docs/EKI_FINAL_QA_REPORT.md`.

## How the pieces fit

- **Deals.** A vendor creates a bundle or a flash sale. Each one gets its own promo code, and that code is how the discount reaches checkout. The public deals feed (`GET /api/promos/public-deals`) lists live bundles and flash sales for the buyer's Home screen and the Deals screen.
- **Checkout.** The server works out the price. A promo code and an automatic Hot Deal campaign never stack: when the buyer types a code, the campaign is skipped. Payment is marked successful only when Stripe's signed webhook arrives, and the webhook is idempotent.
- **Demo world.** Demo accounts (`isTest`) only see demo stores, and real accounts only see real stores. Demo orders are paid with demo credit and never reach Stripe. They are left out of revenue, payouts and reports.
- **Reminders.** The automation detectors find abandoned carts and buyers due a reorder. Before sending, they check marketing consent, quiet hours and dedupe. Delivery is in-app plus push; push fails cleanly when the buyer has no device token.
- **Community Buy.** A campaign has a minimum, a goal and a maximum, all counted in shares. People join, choose shares and pledge a card. The card is charged only if the campaign succeeds.

## Issue 1: Test payments

**Seen:** test payments, discount codes and order confirmation were unreliable. A code that worked in one store was refused in another, and a code typed in lower case failed.

**Root causes**
1. The promo lookup at checkout (`payments.service.ts`) searched every store's codes and was case-sensitive. Two stores can both run `WELCOME10`, so a buyer at one store could be told the code belonged to the other. A buyer typing `welcome10` got "invalid code".
2. Bundle and flash-sale codes were created without `productIds`, so they took money off the whole store order instead of the deal's products (`bundles.service.ts`, `flash-sales.service.ts`).
3. Orders and payments from demo accounts weren't marked `isTest` (`payments.service.ts`, `paystack.service.ts`), so a demo checkout could show up in admin revenue and payouts.
4. Demo-environment orders got raw cuid order numbers instead of `Eki-XXXXXXX` (`demo-environment.service.ts`).
5. Found while recording:
   - The checkout preview showed the campaign discount even after a code was typed. The screen said £39.36 while the server charged £39.78 (`checkout.tsx`).
   - A code below its minimum spend failed with "Minimum order amount is 1500 cents" (`promos.service.ts`).

**Fixes**
- The code is trimmed and upper-cased. The lookup is limited to the stores in the cart, newest first.
- Bundle and flash codes are now scoped to their products, and quantity is passed through to validation.
- Orders and payments take the buyer's `isTest` side.
- Demo orders get Eki order numbers.
- Checkout asks the server for a quote on the typed code (`promoService.validatePromo` with the cart lines, 600 ms debounce). It shows "Checking code…", the server's exact refusal, or "{CODE} applied (replaces {campaign})". The summary shows the same discount the server will charge.
- The minimum-spend error now reads "Spend at least £15.00 to use this code", formatted in the store's currency (`PROMO_MIN_ORDER`).

**Subscription activation:** no defect was found. It is covered by the `e2e_a.cjs` (subscription screens) and `e2e_rd5.cjs` (Regular Delivery) journeys.

## Issue 2: Egusi Soup Bundle missing from the storefront

**Seen:** a vendor created and published the Egusi Soup Bundle, but buyers never saw it.

**Root causes**
1. The public deals feed did not read the `Bundle` and `FlashSale` tables at all; it only listed automatic campaigns.
2. The buyer Home screen dropped deal entries it did not recognise, and the Deals screen had no route from Home.
3. Once the feed was fixed, it also had to hide deals a buyer could not actually buy: a product unpublished or out of stock, a code switched off or used up, or a suspended store.
4. The demo/real boundary applies. A bundle made by a demo vendor is only visible to demo buyers, and the other way round. A production bundle made from a demo account would not appear for real buyers. Confirm this in production, read-only (see the QA report).

**Fixes**
- `bundlesService.listPublic` and `flashSalesService.listPublic` read the real tables, with the purchasability rules above.
- They return items, prices, the code, its type and value, and the store slug.
- Home "Hot Deals" shows bundles and flash sales and links to the Deals screen (`app/(buyer)/index.tsx`).
- Deals cards add the bundle's products to the cart and carry the code to checkout (`app/(buyer)/deals.tsx`).

## Issue 3: Sales automation (abandoned cart and reorder reminders)

**Seen:** there was no safe way to show the reminders working, and reorder reminders were noisy.

**Root causes**
1. No operator trigger existed. Reminders only ran on the scheduler, after the wait periods, so they could not be demonstrated on demand.
2. The reorder detector could send one reminder per product instead of one per buyer per store. Its message named only the first product even though the template renders `{{product_title}}`.
3. The admin "Channels" column printed raw array indices ("0: FAILED, 1: SENT").

**Fixes**
- Added `POST /admin/demo-environments/:id/reminders`. It needs the `users.mutate` permission, admin 2FA where enforced, and an audit reason.
  - It runs the **real** detectors and dispatch for that demo store only (`sendRemindersNow` with `testRecipientsOnly`).
  - It skips the wait periods and quiet hours but **not** consent or dedupe.
  - The admin page has a "Send reminders now" control and a results table showing sent, suppressed and why.
- Reorder reminders are now one per buyer per store. `product_title` lists the products ("Yellow Garri, Palm Oil and 1 more").
- Channel results read "Push failed (no push tokens), In-app sent".

## Issue 4: Community Buy (22 participants for a target of 20)

**Seen:** a campaign showed 22 participants against a target of 20.

**Root causes**
1. Joining a campaign creates a participant row before any pledge. That row stays when a card is never saved or a contribution is cancelled or refunded. The participant count counted rows, so it counted people who had not committed.
2. Participants and shares are different units. The target (goal) is in **shares**, and one person can buy up to 4 shares. Even a correct people count can differ from the share goal in either direction. The goal is not a cap: a campaign can go past its goal up to its **maximum**.

**Fix:** participant counts now include only people with a `PLEDGED`, `PAID`, `PAYMENT_PROCESSING` or `CHARGE_FAILED` contribution (`COUNTED_CONTRIBUTION_STATUSES` in `community-campaigns.service.ts`). This applies everywhere the count is shown. No count is forced or capped. The journey checks that no campaign is above its maximum.

**Demo:** the demo environment creates a **Cow Meat Share** campaign (LIVE; minimum 30, goal 40, maximum 40 shares; £45 per share plus a £2.25 service fee). A demo buyer is added through the normal Admin "create demo buyer" path, not by inserting rows.

**Web limitation:** pledging needs a saved card. The web build has no card sheet (`services/stripePayment.web.ts` reports "unsupported"), and `Alert` does nothing on web, so "Add a card" used to hang on "Saving card...". The payment screen now checks card support first and says on screen that cards are saved in the phone app. The card pledge itself is verified by the `e2e_hold.cjs` harness and needs the native app for a UI run.

## Issue 5: Yellow Garri flash sale (created 6 Dec) not showing

**Seen:** the vendor created a Yellow Garri flash sale on 6 December, and buyers could not find it.

**Root causes**
1. The same deals-feed gap as Issue 2: flash sales were never read into the public feed.
2. The flash-sale code was not scoped to the product, so it would have discounted the whole order.
3. Times are stored as UTC instants. A sale entered with a `+01:00` offset is stored as that same instant and shows only while `startsAt ≤ now ≤ endsAt`. A sale whose start is still in the future (scheduled), whose end has passed (expired), or that is switched off or whose product is unpublished or out of stock does not show. This is correct behaviour, but it was invisible to the vendor.

**Fixes**
- The flash-sale feed reads the `FlashSale` table, with the timing and purchasability rules above, and returns the end time for the countdown.
- The vendor's flash-sale history already showed each sale's state as the server computes it: Active, Scheduled, Expired or Inactive. That screen was unchanged and is in the evidence.
- To confirm in production (read-only): the 6 Dec sale's `startsAt` and `endsAt`, `isActive`, the product's stock and status, and the vendor's `isTest` flag.

## Issue 6: 12 inactive customers but only 3 recipients

**Seen:** Insights said 12 inactive customers, but an offer to them reached 3.

**Root causes**
1. The app worked out the offer audience itself, from the **first 20** buyers returned by a paged list, and sent their IDs. Insights counted from every buyer. The two used different lists and different order statuses.
2. Neither screen explained exclusions. Buyers without marketing consent were silently dropped, so "12" and "3" could never be reconciled.

**Fixes**
- New `vendor-offer-audience.service.ts`. The **server** resolves the audience (`all_buyers`, `inactive_buyers`, a product's buyers, or one buyer) from every buyer. It uses the same order statuses and 30-day rule as Insights (`isInactiveBuyer`, `BUYER_COUNTED_ORDER_STATUSES`). It returns `segmentTotal`, `eligible` and `excluded` with reasons (for example `no_marketing_consent`).
- `sendVendorOffer` sends only to eligible buyers. It reports `sent`, `alreadySent` and `failed`, and audits the full breakdown. Consent is never bypassed.
- The send-offer screen shows the breakdown before sending ("15 matched, 9 will receive, 6 left out: no marketing consent"). After sending it shows a result card, which also works on web, where `Alert` does nothing.
- Insights has a "Win them back" link that opens send-offer with the inactive audience preselected.

## Files changed

**Backend** (`ekiapp-backend-main`)
- `src/modules/promos/`: `promos.service.ts`, `promos.types.ts`, `promos.validation.ts`, `bundles.service.ts`, `flash-sales.service.ts`
- `src/modules/payments/payments.service.ts`, `src/modules/paystack/paystack.service.ts`
- `src/modules/demo/`: `demo-environment.service.ts`, `demo-environment.controller.ts`; `src/modules/admin/admin.routes.ts`
- `src/modules/automation/automation.detectors.ts`
- `src/modules/community-buy/community-campaigns.service.ts`
- `src/modules/messages/messages.service.ts`
- `src/modules/vendors/`: `vendor-offer-audience.service.ts` (new), `vendors-analytics.service.ts`, `vendors-buyers.controller.ts`, `vendors.routes.ts`
- `src/shared/delivery-eligibility.ts`: "GB" and "UK" are treated as the same country.
- Tests:
  - New: `community-participant-count.test.ts`, `vendor-offer-audience.test.ts`.
  - Updated: `automation-detectors`, `bundles`, `delivery-eligibility`, `flash-sales`, `messages-service`, `payments-create-intent`, `promo-product-scope`, `promos-public-deals`, `promos`.

**Mobile and admin** (`ekiapp-frontnend-application-ios-android-main`)
- `app/(buyer)/`: `checkout.tsx`, `deals.tsx`, `index.tsx`, `community-buy-payment.tsx`
- `app/(vendor)/`: `send-offer.tsx`, `analytics.tsx`
- `services/`: `promoService.ts`, `marketingService.ts`
- `admin-web/src/app/demo-environments/page.tsx`, `admin-web/src/lib/services/demo-environments.api.ts`
- `docs/handover/journeys/`: `e2e_audit.cjs` (new), `seed_audit_ui.cjs` (new), `e2e_demo.cjs` (its checks are updated for the deal codes the demo now creates)

No database migrations. No new environment variables.
