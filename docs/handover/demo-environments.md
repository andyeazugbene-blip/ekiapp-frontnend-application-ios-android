# Demo environments

A demo environment is a demo login with its own store, 36 fictional customers and a generated history. It's for filming, UGC creators, vendor training, presentations and trying new features. It's in Admin → People → Demo environments.

Every figure the app shows for it, such as sales, best sellers, repeat buyers, balance and profit, is computed from the seeded orders. Nothing is hard-coded.

## What populate creates

| Area | What's there |
|---|---|
| Store | Profile, verified status, Growth plan, delivery zone |
| Catalogue | The products in the catalogue, published |
| Customers | 36 fictional buyers with addresses, in five patterns: loyal, regular, occasional, lapsed and new |
| History | About 120 to 140 orders over 90 days. Older ones are completed, with a few refunds and cancellations. The last five days always include new orders to accept, packing, dispatched, in transit and delivered. Payments, shipments, reviews and the vendor balance follow from them |
| Promotions | Discount code `WELCOME10` with its redemptions, a bundle, a flash sale running now and one starting soon |
| Engagement | Five abandoned carts, cart recovery, reorder reminders, review requests, win-back and low stock automations, vendor notifications, and personalised offers sent in chat with one reply |
| Foodstuff Subscriptions | An offer with eight subscribers: active, paused and cancelled, with past and upcoming renewals |
| Community Buy | Three campaigns organised by the demo account, two live and one completed, with participants and shares that add up |
| Status gallery | Optional. Every Community Buy, supplier and subscription status, for walkthroughs. Off by default because its campaign names look like test data on camera |

The same seed gives the same story. Dates are always counted back from today.

## The buttons

| Button | What it does |
|---|---|
| Populate | Adds whatever is missing. Running it again adds nothing twice |
| Restore | Removes everything done since, such as orders placed or products added while filming, then rebuilds the same story with dates moved to today. Use it before each take |
| Catalogue | Edit the products as JSON and upload photos. A product keeps its `key`, so changing its details updates it in place. Removing one unpublishes it. Orders stay as they are until the next restore |
| Reset | Removes all activity. The login, store settings and customers stay |

Every action needs a reason and a 2FA code, and is recorded in the audit log.

## Catalogue format

Prices and costs are in pence. `popularity` from 1 to 10 shapes how often it sells.

```json
{
  "storeName": "Mama Put Pantry",
  "storeDescription": "Fresh West African foodstuff, delivered across the UK.",
  "city": "London",
  "logo": "https://...",
  "coverImage": "https://...",
  "products": [
    {
      "key": "egusi-1kg",
      "title": "Ground Egusi 1kg",
      "description": "Finely ground melon seeds for egusi soup.",
      "priceMinor": 1199,
      "costMinor": 720,
      "weightGrams": 1000,
      "category": "Grains & Seeds",
      "stock": 64,
      "images": ["https://..."],
      "popularity": 9
    }
  ]
}
```

Upload each photo with the button above the editor, then paste its link into `images`.

## Kept apart from real data

- Every demo account and store is a test record. Platform analytics, reports, background jobs and payouts leave them out.
- Fictional customers use the reserved `.invalid` email domain. Email to that domain is refused before it reaches the provider, and they have no phone numbers or push tokens.
- Seeded payments are marked as demo and carry no Stripe ids. No real money is involved.
- Notifications are created without delivery records, so nothing is pushed or emailed.
- Reset and restore only reach records linked to the demo accounts, and refuse to run if any of them is a real account.

## Limits

- Store visits and traffic sources aren't seeded. They're recorded in the audit log, which can't be edited or deleted, so inventing them would put false entries in it. Open the demo store's link on a few phones before filming to give the funnel real visits.
- Photos come from the catalogue. Until they're added, the app shows its placeholder.
- Dialogs and pickers on phones were checked in the app's web build, not yet on a device.

## For developers

The engine is in `src/modules/demo/` in the backend. `demo-history.ts` plans the story as plain data and is unit-tested. `demo-purge.ts` follows the schema's own relations, so models added later are covered. `journeys/e2e_demo.cjs` runs the whole flow against a real server and database.
